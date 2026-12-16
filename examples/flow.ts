import { replay } from "../src/replay";
import original from "./hours.json";

const corrected = structuredClone(original);
corrected.news.after.hits = 15;
const incomplete = { ...original, news: { before: original.news.before } };

for (const input of [original, corrected, incomplete]) {
	console.log(JSON.stringify(replay(input)));
}
