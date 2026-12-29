import fs from "node:fs/promises";
import path from "node:path";
import { VIDEO_STYLES } from "../src/library/videoStyleCatalog.ts";
import { renderContentDrivenStyledScenes } from "../server/plugins/native-style-engine.ts";
const out = process.env.EXPLAINER_PARITY_REPORT || path.join(process.cwd(), "explainer-parity-report.json");
const limit = Number(process.env.EXPLAINER_PARITY_LIMIT || 133);
const aspects = (process.env.EXPLAINER_PARITY_ASPECTS || "16:9,9:16").split(",");
const styles = VIDEO_STYLES.filter((s) => s.sourceGroup === "doorless-explainer").slice(0, limit);
const scenes = (styleId, sourceGroup) => [{ kind:"hook", title:"Lời mời rõ ràng", caption:"Một kế hoạch cụ thể giúp cuộc hẹn dễ bắt đầu.", visualDirection:"Hiển thị điện thoại và lịch hẹn theo ngôn ngữ hình ảnh của style.", narration:"Một lời mời rõ ràng giúp người ấy dễ trả lời hơn.", assets:[], data:{}, illustration:"conversation", seconds:1, styleId, sourceGroup, language:"vi" }];
let report = {};
try { report = JSON.parse(await fs.readFile(out, "utf8")); } catch {}
for (const style of styles) for (const aspect of aspects) {
  const key = `${style.id}|${aspect}`;
  if (report[key]?.status === "passed") continue;
  const startedAt = new Date().toISOString();
  try {
    const result = await renderContentDrivenStyledScenes(style.id, "doorless-explainer", { scenes: scenes(style.id, "doorless-explainer"), aspect }, 1);
    report[key] = { status:"passed", startedAt, finishedAt:new Date().toISOString(), result:{ url:result.url, width:result.width, height:result.height, durationSeconds:result.durationSeconds, renderer:result.renderer, sourceRenderer:result.sourceRenderer } };
  } catch (error) { report[key] = { status:"failed", startedAt, finishedAt:new Date().toISOString(), error:error instanceof Error ? error.message : String(error) }; }
  await fs.writeFile(out, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ key, ...report[key] }));
}
const values = Object.values(report);
console.log(JSON.stringify({ report:out, total:values.length, passed:values.filter(v=>v.status==="passed").length, failed:values.filter(v=>v.status!=="passed").length }));