import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import StudentDashboard from "../pages/student/StudentDashboard";
import NewProject from "../pages/student/NewProject";
import MentorPanel from "../pages/mentor/MentorPanel";
import MentorProjects from "../pages/mentor/MentorProjects";
import MentorNetwork from "../pages/mentor/MentorNetwork";
import MentorProfile from "../pages/mentor/MentorProfile";
import Register from "../pages/public/Register";
import Landing from "../pages/public/Landing";
import MentorIndicators from "../pages/mentor/MentorIndicators";
import Feed from "../pages/shared/Feed";
import MyProjects from "../pages/student/MyProjects";
import ExploreSteam from "../pages/student/ExploreSteam";
import Notifications from "../pages/shared/Notifications";
import NotificationSettings from "../pages/shared/NotificationSettings";
import Portfolio from "../pages/student/Portfolio";
import Verify from "../pages/public/Verify";
import PublicPortfolio from "../pages/public/PublicPortfolio";
import MentorExplore from "../pages/mentor/MentorExplore";
import PostDetail from "../pages/shared/PostDetail";
import Chat from "../pages/mentor/Chat";
import ChatWidget from "../components/chat/ChatWidget";
import ModerationQueue from "../pages/admin/ModerationQueue";
import CookieConsentBanner from "../components/legal/CookieConsentBanner";
import { useIsAdmin } from "../hooks/useIsAdmin";
import { analytics } from "../services/analytics";
import { useEffect } from "react";
import { useApi } from "../services/useApi";
import { homeFor, isLoggedIn } from "../services/api";

const STUDENT = ["student"];
const MENTOR = ["mentor"];

// Portal do Estudante: tudo, exceto o cadastro, exige estar cadastrado/logado.
function Protected({ children }) {
    const { ready } = useApi();
    const { pathname } = useLocation();
    if (!ready) return null;
    return isLoggedIn() ? children : <Navigate to="/entrar" replace state={{ from: pathname }} />;
}
function Guard({ roles, children }) {
    const { user, ready } = useApi();
    if (!ready) return null;
    if (!isLoggedIn()) return <Navigate to="/entrar" replace />;
    return roles.includes(user.role) ? children : <Navigate to={homeFor(user.role)} replace />;
}
// Moderação: o papel de admin vem do servidor (tabela admins). As rotas da API e as RPCs
// checam de novo; esta guarda só evita mostrar a tela a quem não é admin.
function AdminGuard({ children }) {
    const { user, ready } = useApi();
    const isAdmin = useIsAdmin(isLoggedIn() ? user.id : null);
    if (!ready) return null;
    if (!isLoggedIn()) return <Navigate to="/entrar" replace />;
    if (isAdmin === null) return null;
    return isAdmin ? children : <Navigate to={homeFor(user.role)} replace />;
}
// Analytics: identifica só pelo id interno, e só depois do aceite de cookies (ver services/analytics).
function AnalyticsIdentity() {
    const { user, ready } = useApi();
    const id = ready && isLoggedIn() ? user.id : null;
    useEffect(() => { analytics.setUser(id); }, [id]);
    return null;
}
// Link dos e-mails (/notificacoes/preferencias): leva à tela do portal de cada perfil.
function SettingsRedirect() {
    const { user } = useApi();
    return <Navigate to={`${user.role === "mentor" ? "/mentor" : "/aluno"}/notificacoes/preferencias`} replace />;
}
// Visitante vê a landing; quem já está logado vai direto ao seu portal.
function Home() {
    const { user, ready } = useApi();
    if (!ready) return null;
    return isLoggedIn() ? <Navigate to={homeFor(user.role)} replace /> : <Landing />;
}
function Auth() {
    const { user, ready } = useApi();
    const location = useLocation();
    if (!ready) return null;
    const from = location.state?.from;
    const dest = from?.startsWith("/publicacao/") ? from : homeFor(user.role);
    return isLoggedIn() ? <Navigate to={dest} replace /> : <Register />;
}

export default function App() {
    return (
        <BrowserRouter>
            <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/entrar" element={<Auth />} />
                <Route path="/verificar/:code" element={<Verify />} />
                <Route path="/p/:slug" element={<PublicPortfolio />} />
                <Route path="/aluno/portfolio" element={<Guard roles={STUDENT}><Portfolio /></Guard>} />
                <Route path="/cadastro" element={<Navigate to="/entrar" replace />} />
                <Route path="/feed" element={<Protected><Feed /></Protected>} />
                <Route path="/publicacao/:id" element={<Protected><PostDetail /></Protected>} />
                <Route path="/projeto/:id" element={<Protected><PostDetail /></Protected>} />
                <Route path="/aluno" element={<Guard roles={STUDENT}><StudentDashboard /></Guard>} />
                <Route path="/aluno/projetos" element={<Guard roles={STUDENT}><MyProjects /></Guard>} />
                <Route path="/aluno/explorar" element={<Guard roles={STUDENT}><ExploreSteam /></Guard>} />
                <Route path="/aluno/notificacoes" element={<Guard roles={STUDENT}><Notifications /></Guard>} />
                <Route path="/aluno/novo-projeto" element={<Guard roles={STUDENT}><NewProject /></Guard>} />
                <Route path="/mentor" element={<Guard roles={MENTOR}><MentorPanel /></Guard>} />
                <Route path="/mentor/projetos" element={<Guard roles={MENTOR}><MentorProjects /></Guard>} />
                <Route path="/mentor/projetos/:id" element={<Guard roles={MENTOR}><PostDetail /></Guard>} />
                <Route path="/mentor/explorar" element={<Guard roles={MENTOR}><MentorExplore /></Guard>} />
                <Route path="/mentor/conexoes" element={<Guard roles={MENTOR}><MentorNetwork /></Guard>} />
                <Route path="/mentor/chat" element={<Guard roles={MENTOR}><Chat /></Guard>} />
                <Route path="/mentor/chat/:id" element={<Guard roles={MENTOR}><Chat /></Guard>} />
                <Route path="/mentor/notificacoes" element={<Guard roles={MENTOR}><Notifications /></Guard>} />
                <Route path="/mentor/notificacoes/preferencias" element={<Guard roles={MENTOR}><NotificationSettings /></Guard>} />
                <Route path="/aluno/notificacoes/preferencias" element={<Guard roles={STUDENT}><NotificationSettings /></Guard>} />
                <Route path="/notificacoes/preferencias" element={<Protected><SettingsRedirect /></Protected>} />
                <Route path="/mentor/indicadores" element={<Guard roles={MENTOR}><MentorIndicators /></Guard>} />
                <Route path="/mentores/chat" element={<Navigate to="/mentor/chat" replace />} />
                <Route path="/mentores/:id" element={<Protected><MentorProfile /></Protected>} />
                <Route path="/admin/moderacao" element={<AdminGuard><ModerationQueue /></AdminGuard>} />
                <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            <ChatWidget />
            <CookieConsentBanner />
            <AnalyticsIdentity />
        </BrowserRouter>
    );
}
