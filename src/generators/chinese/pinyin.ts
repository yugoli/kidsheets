import { pinyin } from "pinyin-pro";

export function pinyinOf(text: string): string {
  return pinyin(text, { toneType: "symbol" });
}
