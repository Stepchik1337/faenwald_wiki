import { currentAccount } from "@/server/auth";
import { allows } from "@/domain/accounts";
import { StateNavigation } from "@/components/player/StateNavigation";
import "@/components/player/hub.css";

export default async function PlayerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const account = await currentAccount();
  return (
    <div className="state-workspace">
      <StateNavigation
        signedIn={!!account}
        reforms={allows(account, "reforms.read")}
      />
      {children}
    </div>
  );
}
