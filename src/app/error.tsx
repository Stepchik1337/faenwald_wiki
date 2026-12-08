"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section>
      <h1>Не удалось загрузить страницу</h1>
      <p>Проверьте подключение к базе данных и повторите попытку.</p>
      <button onClick={reset}>Повторить</button>
    </section>
  );
}
