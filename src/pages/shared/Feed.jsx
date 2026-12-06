import SocialShell from "../../components/layout/SocialShell";
import FeedList from "../../components/feed/FeedList";
import WelcomeBanner from "../../components/feed/WelcomeBanner";

export { Chips } from "../../components/feed/FeedList";

export default function Feed() {
  return (
    <SocialShell>
      <WelcomeBanner />
      <div className="mx-auto mb-5 max-w-2xl">
        <h2 className="font-display text-2xl font-semibold tracking-tight text-ink">Feed da comunidade</h2>
        <p className="page-sub">Projetos publicados por estudantes. Materiais confidenciais nunca aparecem aqui.</p>
      </div>
      <FeedList />
    </SocialShell>
  );
}
