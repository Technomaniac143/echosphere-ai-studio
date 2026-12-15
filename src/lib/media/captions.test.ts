import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { CaptionAccumulator, decodeCaption } from "./captions";

const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const gzip = (value: unknown) => new Uint8Array(gzipSync(Buffer.from(JSON.stringify(value))));

describe("decodeCaption", () => {
  it("reads gzipped JSON transcripts", async () => {
    const caption = await decodeCaption(
      gzip({
        transcript: {
          uid: 123456,
          sentenceId: 7,
          isFinal: false,
          text: "ignored when results exist",
          results: [
            { text: "I led the ", isFinal: true },
            { text: "migration", isFinal: false },
          ],
        },
      }),
    );
    expect(caption).toEqual({ uid: 123456, key: "7", text: "I led the migration", isFinal: false });
  });

  it("reads plain JSON and falls back to the text field", async () => {
    const caption = await decodeCaption(
      encode({ transcript: { uid: 5, textTs: 99, isFinal: true, text: " Hello " } }),
    );
    expect(caption).toEqual({ uid: 5, key: "99", text: "Hello", isFinal: true });
  });

  it("ignores translations and anything unreadable", async () => {
    expect(await decodeCaption(encode({ translation: { uid: 5 } }))).toBeNull();
    expect(await decodeCaption(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});

describe("CaptionAccumulator", () => {
  it("refines each sentence in place and keeps sentence order", () => {
    const acc = new CaptionAccumulator();
    acc.add({ uid: 1, key: "1", text: "I think", isFinal: false });
    acc.add({ uid: 1, key: "1", text: "I think we should", isFinal: true });
    expect(acc.add({ uid: 1, key: "2", text: "ship  it", isFinal: false })).toBe(
      "I think we should ship it",
    );
    acc.reset();
    expect(acc.text()).toBe("");
  });
});
