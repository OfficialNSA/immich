import { CaptionFace, CaptionPhrase, renderCaption } from 'src/utils/caption.js';

const caption = 'The image shows a man and a little girl sitting on top of a bed in a room.';

const phrases: CaptionPhrase[] = [
  { phrase: 'a man', boxes: [[0.6, 0, 1, 0.4]] },
  { phrase: 'a little girl', boxes: [[0, 0.1, 0.5, 1]] },
  { phrase: 'a bed', boxes: [[0, 0.5, 1, 1]] },
];

const face = (name: string | null, x: number, y: number, size = 0.1): CaptionFace => ({
  name,
  x1: x,
  y1: y,
  x2: x + size,
  y2: y + size,
});

describe(renderCaption.name, () => {
  it('should keep the caption without phrases', () => {
    expect(renderCaption(caption, null, [face('Samira', 0.1, 0.2)])).toBe(caption);
  });

  it('should keep the caption without faces', () => {
    expect(renderCaption(caption, phrases, [])).toBe(caption);
  });

  it('should replace a person phrase with the name of the face inside it', () => {
    expect(renderCaption(caption, phrases, [face('Samira', 0.1, 0.2)])).toBe(
      'The image shows a man and Samira sitting on top of a bed in a room.',
    );
  });

  it('should replace several person phrases', () => {
    expect(renderCaption(caption, phrases, [face('Samira', 0.1, 0.2), face('Josua', 0.7, 0.1)])).toBe(
      'The image shows Josua and Samira sitting on top of a bed in a room.',
    );
  });

  it('should keep the phrase for unnamed faces', () => {
    expect(renderCaption(caption, phrases, [face(null, 0.1, 0.2)])).toBe(caption);
  });

  it('should not replace objects', () => {
    expect(renderCaption(caption, [phrases[2]], [face('Samira', 0.5, 0.7)])).toBe(caption);
  });

  it('should use the largest face for a singular phrase', () => {
    expect(renderCaption(caption, phrases, [face('Lina', 0.1, 0.2, 0.05), face('Samira', 0.2, 0.5, 0.2)])).toBe(
      'The image shows a man and Samira sitting on top of a bed in a room.',
    );
  });

  it('should assign a face to the smallest box containing it', () => {
    const nested: CaptionPhrase[] = [
      { phrase: 'a group of people', boxes: [[0, 0, 1, 1]] },
      { phrase: 'a boy', boxes: [[0, 0, 0.3, 0.3]] },
    ];

    expect(renderCaption('A group of people and a boy on a beach.', nested, [face('Tim', 0.05, 0.05)])).toBe(
      'A group of people and Tim on a beach.',
    );
  });

  it('should name everyone in a plural phrase when all faces are named', () => {
    const group: CaptionPhrase[] = [{ phrase: 'two children', boxes: [[0, 0, 1, 1]] }];

    expect(
      renderCaption('Two children playing in the snow.', group, [face('Samira', 0.1, 0.1), face('Lina', 0.5, 0.5)]),
    ).toBe('Samira and Lina playing in the snow.');
  });

  it('should keep a plural phrase when a face is unnamed', () => {
    const group: CaptionPhrase[] = [{ phrase: 'two children', boxes: [[0, 0, 1, 1]] }];

    expect(
      renderCaption('Two children playing in the snow.', group, [face('Samira', 0.1, 0.1), face(null, 0.5, 0.5)]),
    ).toBe('Two children playing in the snow.');
  });

  it('should list three names', () => {
    const group: CaptionPhrase[] = [{ phrase: 'a family', boxes: [[0, 0, 1, 1]] }];
    const faces = [face('Anna', 0.1, 0.1), face('Ben', 0.4, 0.1), face('Cleo', 0.7, 0.1)];

    expect(renderCaption('A family at the lake.', group, faces)).toBe('Anna, Ben and Cleo at the lake.');
  });

  it('should ignore phrases that are not part of the caption', () => {
    expect(renderCaption('A dog on a sofa.', phrases, [face('Samira', 0.1, 0.2)])).toBe('A dog on a sofa.');
  });
});
