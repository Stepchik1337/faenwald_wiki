"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section>
      <h1>Не удалось загрузить страницу</h1>
      <p>
        Повторите попытку. Если страница по-прежнему недоступна, вернитесь к ней
        позже.
      </p>
      <button className="button" type="button" onClick={reset}>
        Повторить
      </button>
    </section>
  );
}
