// The MCP endpoint uses the same parser as the browser's import worker.
import { readFileSync } from "node:fs";
import { read } from "./src/room/readScore.ts";

try {
  const source = readFileSync(0, "utf8");
  const song = read(source);
  if (song.title.length > 200) throw Error("曲名不能超过 200 字。");
  process.stdout.write(JSON.stringify({
    title: song.title.trim(), bars: song.bars.length, bpm: song.bpm,
    meter: song.beats + "/" + song.unit, hasLyrics: song.hasLyrics,
    chords: song.shapes.map(c => c.name),
  }));
} catch (error) {
  process.stdout.write(JSON.stringify({ error: error.message.slice(0, 500) }));
}
