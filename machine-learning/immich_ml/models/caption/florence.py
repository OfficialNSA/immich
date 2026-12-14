import json
import os
import re
from dataclasses import dataclass
from functools import cached_property
from pathlib import Path
from typing import Any

import numpy as np
import onnxruntime as ort
from huggingface_hub import snapshot_download
from numpy.typing import NDArray
from PIL import Image
from tokenizers import Tokenizer

from immich_ml.config import log, settings
from immich_ml.models.base import InferenceModel
from immich_ml.models.constants import get_caption_repository
from immich_ml.models.transforms import decode_pil
from immich_ml.schemas import (
    CaptionOptions,
    CaptionOutput,
    CaptionPhrase,
    ModelSession,
    ModelSource,
    ModelTask,
    ModelType,
    Shape,
)

PROMPT = "Describe in detail what is shown in the image."
GROUNDING_PROMPT = "Locate the phrases in the caption: {caption}"
LOCATION_BINS = 1000
LOCATION = re.compile(r"<loc_(\d+)>")
PHRASE = re.compile(r"([^<]+)((?:<loc_\d+>)+)")
IMAGE_SIZE = 768
IMAGE_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32).reshape(3, 1, 1)
IMAGE_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32).reshape(3, 1, 1)
DECODER_START_TOKEN = 2
BOS_TOKEN = 0
EOS_TOKEN = 2
MAX_NEW_TOKENS = 96
MAX_GROUNDING_TOKENS = 256
CAPTION_NO_REPEAT_NGRAM_SIZE = 3
GROUNDING_NO_REPEAT_NGRAM_SIZE = 5
MAX_BOXES_PER_PHRASE = 4

GRAPHS = {
    "vision": "onnx/vision_encoder.onnx",
    "embed": "onnx/embed_tokens.onnx",
    "encoder": "onnx/encoder_model_quantized.onnx",
    "decoder": "onnx/decoder_model_merged_quantized.onnx",
}
FILES = [*GRAPHS.values(), "tokenizer.json", "config.json", "generation_config.json", "preprocessor_config.json"]


@dataclass
class FlorenceSession:
    vision: ort.InferenceSession
    embed: ort.InferenceSession
    encoder: ort.InferenceSession
    decoder: ort.InferenceSession

    @property
    def shapes(self) -> tuple[Shape, ...]:
        return (Shape(1),)

    @property
    def batches(self) -> tuple[int, ...]:
        return (1,)

    def warm(self) -> None:
        pass


def _blocked_ngrams(tokens: list[int], size: int) -> set[int]:
    if len(tokens) < size:
        return set()
    prefix = tuple(tokens[-(size - 1) :])
    return {
        tokens[index + size - 1]
        for index in range(len(tokens) - size + 1)
        if tuple(tokens[index : index + size - 1]) == prefix
    }


class FlorenceCaptioner(InferenceModel[CaptionOptions]):
    depends = []
    identity = (ModelType.CAPTION, ModelTask.CAPTION)
    sources = (ModelSource.FLORENCE,)
    threads = 4

    def download(self) -> None:
        if self.cached:
            return
        repository = get_caption_repository(self.model_name)
        log.info(f"Downloading caption model '{self.model_name}' from {repository} to {self.model_dir}.")
        snapshot_download(repository, local_dir=self.model_dir, allow_patterns=FILES)
        if not self.cached:
            raise FileNotFoundError(f"Model file not found: {self.model_path}")

    @property
    def model_path(self) -> Path:
        return self.model_dir / GRAPHS["decoder"]

    @property
    def cached(self) -> bool:
        return all((self.model_dir / file).is_file() for file in FILES)

    def _load(self) -> ModelSession:
        options = ort.SessionOptions()
        options.intra_op_num_threads = settings.model_intra_op_threads or min(self.threads, os.cpu_count() or 1)
        options.inter_op_num_threads = 1
        options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        providers = self._providers()
        log.info(f"Running caption model '{self.model_name}' with {[name for name, _ in providers]}")
        sessions = {
            name: ort.InferenceSession(str(self.model_dir / path), options, providers=providers)
            for name, path in GRAPHS.items()
        }
        return FlorenceSession(**sessions)  # type: ignore[return-value]

    def _providers(self) -> list[tuple[str, dict[str, Any]]]:
        providers: list[tuple[str, dict[str, Any]]] = []
        if "CUDAExecutionProvider" in ort.get_available_providers():
            cuda = {"device_id": settings.device_id, "arena_extend_strategy": "kSameAsRequested"}
            providers.append(("CUDAExecutionProvider", cuda))
        providers.append(("CPUExecutionProvider", {}))
        return providers

    @cached_property
    def tokenizer(self) -> Tokenizer:
        return Tokenizer.from_file(str(self.model_dir / "tokenizer.json"))

    def _prompt_ids(self, prompt: str) -> NDArray[np.int64]:
        return np.array([self.tokenizer.encode(prompt).ids], dtype=np.int64)

    @cached_property
    def decoder_layout(self) -> tuple[list[str], dict[str, tuple[int, int]]]:
        session: FlorenceSession = self.session  # type: ignore[assignment]
        config = json.loads((self.model_dir / "config.json").read_text(encoding="utf-8"))["text_config"]
        heads = int(config["decoder_attention_heads"])
        head_dim = int(config["d_model"]) // heads
        past = [node.name for node in session.decoder.get_inputs() if node.name.startswith("past_key_values.")]
        return past, {name: (heads, head_dim) for name in past}

    def _predict(self, inputs: Image.Image | bytes, options: CaptionOptions) -> CaptionOutput:
        session: FlorenceSession = self.session  # type: ignore[assignment]
        image = decode_pil(inputs).convert("RGB").resize((IMAGE_SIZE, IMAGE_SIZE), Image.Resampling.BICUBIC)
        pixels = (np.asarray(image, dtype=np.float32).transpose(2, 0, 1) / 255.0 - IMAGE_MEAN) / IMAGE_STD
        image_features = session.vision.run(None, {"pixel_values": pixels[np.newaxis].astype(np.float32)})[0]

        caption = options.caption
        if caption is None:
            tokens = self._generate(image_features, PROMPT, MAX_NEW_TOKENS, CAPTION_NO_REPEAT_NGRAM_SIZE)
            caption = self.tokenizer.decode(tokens, skip_special_tokens=True).strip()

        phrases: list[CaptionPhrase] = []
        if options.grounding and caption:
            prompt = GROUNDING_PROMPT.format(caption=caption)
            tokens = self._generate(image_features, prompt, MAX_GROUNDING_TOKENS, GROUNDING_NO_REPEAT_NGRAM_SIZE)
            phrases = _parse_phrases(self.tokenizer.decode(tokens, skip_special_tokens=False))

        return {"caption": caption, "phrases": phrases}

    def _generate(
        self, image_features: NDArray[np.float32], prompt: str, max_tokens: int, no_repeat_ngram_size: int
    ) -> list[int]:
        session: FlorenceSession = self.session  # type: ignore[assignment]
        prompt_embeds = session.embed.run(None, {"input_ids": self._prompt_ids(prompt)})[0]
        encoder_embeds = np.concatenate([image_features, prompt_embeds], axis=1).astype(np.float32)
        attention_mask = np.ones(encoder_embeds.shape[:2], dtype=np.int64)
        encoder_states = session.encoder.run(None, {"inputs_embeds": encoder_embeds, "attention_mask": attention_mask})[
            0
        ]

        past_names, past_shapes = self.decoder_layout
        past: dict[str, NDArray[np.float32]] = {
            name: np.zeros((1, heads, 0, head_dim), dtype=np.float32) for name, (heads, head_dim) in past_shapes.items()
        }
        output_names = [node.name for node in session.decoder.get_outputs()]
        decoder_inputs = {node.name for node in session.decoder.get_inputs()}

        tokens: list[int] = []
        next_token = DECODER_START_TOKEN
        for step in range(max_tokens):
            token_embeds = session.embed.run(None, {"input_ids": np.array([[next_token]], dtype=np.int64)})[0]
            feed: dict[str, Any] = {
                "inputs_embeds": token_embeds.astype(np.float32),
                "encoder_hidden_states": encoder_states,
                "encoder_attention_mask": attention_mask,
                **past,
            }
            if "use_cache_branch" in decoder_inputs:
                feed["use_cache_branch"] = np.array([step > 0], dtype=np.bool_)
            outputs = dict(zip(output_names, session.decoder.run(None, feed)))

            for name in past_names:
                present = name.replace("past_key_values.", "present.")
                if step == 0 or ".decoder." in name:
                    past[name] = outputs[present]

            if step == 0:
                next_token = BOS_TOKEN
            else:
                logits = outputs["logits"][0, -1].astype(np.float32)
                for blocked in _blocked_ngrams(tokens, no_repeat_ngram_size):
                    logits[blocked] = -np.inf
                next_token = int(np.argmax(logits))
            if next_token == EOS_TOKEN:
                break
            tokens.append(next_token)

        return tokens


def _parse_phrases(text: str) -> list[CaptionPhrase]:
    text = text.replace("<s>", "").replace("</s>", "").replace("<pad>", "")
    phrases: list[CaptionPhrase] = []
    for match in PHRASE.finditer(text):
        phrase = match.group(1).strip()
        bins = [int(value) for value in LOCATION.findall(match.group(2))]
        boxes: list[list[float]] = []
        for index in range(0, len(bins) - len(bins) % 4, 4):
            box = [(bins[index + offset] + 0.5) / LOCATION_BINS for offset in range(4)]
            if box not in boxes and len(boxes) < MAX_BOXES_PER_PHRASE:
                boxes.append(box)
        if phrase and boxes:
            phrases.append({"phrase": phrase, "boxes": boxes})
    return phrases
