import {createClient} from "@libsql/client";
import {readFile} from "node:fs/promises";

const migration="016_battle_rules.sql";
const statements=(await readFile("release/migrations/"+migration,"utf8")).split("--> statement-breakpoint").map(s=>s.trim());
const client=createClient({url:process.env.TURSO_DATABASE_URL.replace(/^libsql:/,"https:"),authToken:process.env.TURSO_AUTH_TOKEN});
let stage="start";
try {
 const tx=await client.transaction("write");
 try {
  stage="prerequisites";
  const markers=(await tx.execute("SELECT name FROM migrations")).rows.map(r=>r.name);
  if(!markers.includes("015_home_featured.sql"))throw Error();
  const counts=async()=>JSON.stringify((await tx.execute(`SELECT
    (SELECT count(*) FROM users) AS accounts,
    (SELECT count(*) FROM articles) AS articles,
    (SELECT count(*) FROM article_revisions) AS revisions,
    (SELECT count(*) FROM game_states) AS states,
    (SELECT count(*) FROM game_reports) AS reports,
    (SELECT count(*) FROM game_orders) AS orders`)).rows);
  const original=await counts();
  if(!markers.includes(migration)){
    stage="create rule revisions";
    for(const statement of statements)await tx.execute(statement);
    await tx.execute({sql:"INSERT INTO migrations(name) VALUES(?)",args:[migration]});
  }
  stage="validate";
  const result=await tx.execute("SELECT count(*) AS n FROM battle_rules");
  if(result.rows.length!==1||Number(result.rows[0].n)!==0)throw Error();
  if((await tx.execute("PRAGMA foreign_key_check")).rows.length||await counts()!==original)throw Error();
  stage="commit";
  await tx.commit();
  console.log("Migration 016 confirmed. Original counts preserved, foreign keys verified.");
 }finally{tx.close()}
}catch{
 console.error("Migration stopped at "+stage+". Driver output withheld.");
 process.exitCode=1;
}finally{client.close()}
