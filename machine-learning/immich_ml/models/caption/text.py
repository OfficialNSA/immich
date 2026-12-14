import os
from functools import cached_property
from pathlib import Path
from typing import Any

import numpy as np
import onnxruntime as ort
from huggingface_hub import snapshot_download
from numpy.typing import NDArray
from tokenizers import Tokenizer

from immich_ml.config import log, settings
from immich_ml.models.base import InferenceModel
from immich_ml.models.constants import get_caption_text_repository
from immich_ml.models.transforms import serialize_np_array
from immich_ml.schemas import CaptionTextOptions, ModelSession, ModelSource, ModelTask, ModelType, Shape

MAX_TOKENS = 512
MODEL_FILE = "onnx/model.onnx"
FILES = [MODEL_FILE, "onnx/tokenizer.json", "onnx/config.json"]


class TextSession:
    def __init__(self, session: ort.InferenceSession) -> None:
        self.session = session

    @property
    def shapes(self) -> tuple[Shape, ...]:
        return (Shape(1),)

    @property
    def batches(self) -> tuple[int, ...]:
        return (1,)

    def warm(self) -> None:
        pass


class CaptionTextEncoder(InferenceModel[CaptionTextOptions]):
    depends = []
    identity = (ModelType.TEXTUAL, ModelTask.CAPTION)
    sources = (ModelSource.E5,)

    def download(self) -> None:
        if self.cached:
            return
        repository = get_caption_text_repository(self.model_name)
        log.info(f"Downloading caption text model '{self.model_name}' from {repository} to {self.model_dir}.")
        snapshot_download(repository, local_dir=self.model_dir, allow_patterns=FILES)
        if not self.cached:
            raise FileNotFoundError(f"Model file not found: {self.model_path}")

    @property
    def model_path(self) -> Path:
        return self.model_dir / MODEL_FILE

    @property
    def cached(self) -> bool:
        return all((self.model_dir / file).is_file() for file in FILES)

    def _load(self) -> ModelSession:
        options = ort.SessionOptions()
        options.intra_op_num_threads = settings.model_intra_op_threads or min(self.threads, os.cpu_count() or 1)
        options.inter_op_num_threads = 1
        options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        providers: list[tuple[str, dict[str, Any]]] = []
        if "CUDAExecutionProvider" in ort.get_available_providers():
            providers.append(("CUDAExecutionProvider", {"device_id": settings.device_id}))
        providers.append(("CPUExecutionProvider", {}))
        session = ort.InferenceSession(str(self.model_path), options, providers=providers)
        return TextSession(session)  # type: ignore[return-value]

    @cached_property
    def tokenizer(self) -> Tokenizer:
        tokenizer = Tokenizer.from_file(str(self.model_dir / "onnx" / "tokenizer.json"))
        tokenizer.enable_truncation(MAX_TOKENS)
        tokenizer.no_padding()
        return tokenizer

    def _predict(self, inputs: str, options: CaptionTextOptions) -> str:
        session: TextSession = self.session  # type: ignore[assignment]
        encoding = self.tokenizer.encode(f"{options.prefix}: {inputs}")
        input_ids = np.array([encoding.ids], dtype=np.int64)
        attention_mask = np.array([encoding.attention_mask], dtype=np.int64)
        feed: dict[str, NDArray[np.int64]] = {"input_ids": input_ids, "attention_mask": attention_mask}
        if "token_type_ids" in {node.name for node in session.session.get_inputs()}:
            feed["token_type_ids"] = np.zeros_like(input_ids)
        hidden: NDArray[np.float32] = session.session.run(None, feed)[0][0]
        mask = attention_mask[0].astype(np.float32)[:, np.newaxis]
        pooled = (hidden * mask).sum(axis=0) / max(float(mask.sum()), 1.0)
        embedding = pooled / max(float(np.linalg.norm(pooled)), 1e-12)
        return serialize_np_array(embedding.astype(np.float32))
