import "dotenv/config";
import { migrateTurso } from "./turso-migrations";

await migrateTurso((name) => console.log(`Applied ${name}`));
