import WikiLayout from "./(wiki)/layout";
import WikiNotFound from "./(wiki)/not-found";

export default function NotFound() {
  return (
    <WikiLayout>
      <WikiNotFound />
    </WikiLayout>
  );
}
