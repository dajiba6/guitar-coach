import type { Song } from "./score";
export function parse(source: string): Promise<Song> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./parse.worker.ts", import.meta.url), {
      type: "module",
    });
    const finish = () => {
      clearTimeout(timer);
      worker.terminate();
    };
    const fail = (message: string) => {
      finish();
      reject(new Error(message));
    };
    const timer = setTimeout(
      () => fail("解析超时，请缩短乐谱或检查格式。"),
      12000,
    );
    worker.onmessage = ({ data }) => {
      if (data.error) fail(data.error);
      else {
        finish();
        resolve(data.song);
      }
    };
    worker.onerror = () => fail("无法加载解析器，请刷新后重试。");
    worker.postMessage(source);
  });
}
