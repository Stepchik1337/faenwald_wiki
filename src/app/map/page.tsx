import styles from "./map.module.css";
import { Atlas } from "./Atlas";
import { platformSections } from "@/domain/platform";

const { title } = platformSections.map;

export const metadata = { title };

export default function Page() {
  return (
    <main id="content" className={styles.page}>
      <h1 className={styles.hidden}>{title}</h1>
      <Atlas />
    </main>
  );
}
