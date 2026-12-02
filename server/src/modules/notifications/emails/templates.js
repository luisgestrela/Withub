import { createElement as h } from "react";
import { Body, Button, Container, Head, Heading, Hr, Html, Preview, Section, Text, render } from "@react-email/components";

// Templates de e-mail em React Email (sem JSX, para o servidor rodar sem build).
// Cores da marca: navy #003C5F, azul #0B5FFF.
const styles = {
  body: { backgroundColor: "#F6F7F9", fontFamily: "Inter, Arial, sans-serif", color: "#0D1117", margin: 0, padding: "24px 0" },
  container: { backgroundColor: "#FFFFFF", borderRadius: "16px", maxWidth: "560px", margin: "0 auto", padding: "32px" },
  brand: { color: "#003C5F", fontSize: "18px", fontWeight: 700, margin: "0 0 24px" },
  heading: { fontSize: "22px", lineHeight: "28px", margin: "0 0 12px", color: "#0D1117" },
  text: { fontSize: "15px", lineHeight: "24px", margin: "0 0 12px", color: "#0D1117" },
  muted: { fontSize: "12px", lineHeight: "18px", color: "#57606A", margin: 0 },
  button: { backgroundColor: "#003C5F", color: "#FFFFFF", borderRadius: "999px", padding: "12px 22px", fontSize: "14px", fontWeight: 600, textDecoration: "none" },
  item: { fontSize: "14px", lineHeight: "22px", margin: "0 0 8px", color: "#0D1117" },
};

function Layout({ preview, title, children, actionUrl, actionLabel, settingsUrl }) {
  return h(Html, { lang: "pt-BR" },
    h(Head),
    h(Preview, null, preview),
    h(Body, { style: styles.body },
      h(Container, { style: styles.container },
        h(Text, { style: styles.brand }, "WitHub"),
        h(Heading, { as: "h1", style: styles.heading }, title),
        children,
        actionUrl && h(Section, { style: { margin: "24px 0" } }, h(Button, { href: actionUrl, style: styles.button }, actionLabel)),
        h(Hr, { style: { borderColor: "#E9ECF1", margin: "24px 0" } }),
        h(Text, { style: styles.muted }, "Você recebeu este e-mail porque tem uma conta no WitHub. ",
          settingsUrl ? "Ajuste o que recebe em Preferências de notificação: " + settingsUrl : ""),
      ),
    ),
  );
}

const paragraph = (text) => h(Text, { style: styles.text }, text);
const fmtDate = (iso) => new Intl.DateTimeFormat("pt-BR", { dateStyle: "full", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(iso));

// Cada template devolve { subject, element }.
export const templates = {
  mentorship_requested: ({ projectTitle, fromName, toMentor, url, settingsUrl }) => ({
    subject: toMentor ? `Pedido de mentoria: ${projectTitle}` : `Oferta de mentoria para ${projectTitle}`,
    element: h(Layout, {
      preview: toMentor ? `${fromName} pediu sua mentoria` : `${fromName} quer acompanhar seu projeto`,
      title: toMentor ? "Você recebeu um pedido de mentoria" : "Um mentor quer acompanhar seu projeto",
      actionUrl: url, actionLabel: "Ver o pedido", settingsUrl,
    }, paragraph(toMentor
      ? `${fromName} pediu que você acompanhe o projeto "${projectTitle}".`
      : `${fromName} se ofereceu para acompanhar o projeto "${projectTitle}". Você decide se aceita.`)),
  }),
  mentorship_accepted: ({ projectTitle, fromName, url, settingsUrl }) => ({
    subject: `Mentoria aceita: ${projectTitle}`,
    element: h(Layout, { preview: `${fromName} aceitou a mentoria`, title: "Mentoria aceita", actionUrl: url, actionLabel: "Abrir o projeto", settingsUrl },
      paragraph(`${fromName} aceitou a mentoria do projeto "${projectTitle}". Vocês já podem combinar o primeiro encontro.`)),
  }),
  feedback_received: ({ projectTitle, fromName, url, settingsUrl }) => ({
    subject: `Novo feedback em ${projectTitle}`,
    element: h(Layout, { preview: `${fromName} enviou um feedback`, title: "Você recebeu um feedback", actionUrl: url, actionLabel: "Ler o feedback", settingsUrl },
      paragraph(`${fromName} enviou um feedback sobre o projeto "${projectTitle}".`)),
  }),
  project_evaluated: ({ projectTitle, fromName, approved, url, settingsUrl }) => ({
    subject: approved ? `Projeto aprovado: ${projectTitle}` : `Ajustes pedidos em ${projectTitle}`,
    element: h(Layout, {
      preview: approved ? "Seu projeto foi aprovado" : "Seu mentor pediu ajustes",
      title: approved ? "Seu projeto foi aprovado" : "Seu mentor pediu ajustes",
      actionUrl: url, actionLabel: "Ver a avaliação", settingsUrl,
    }, paragraph(approved
      ? `${fromName} aprovou o projeto "${projectTitle}". A publicação no feed continua com o mentor.`
      : `${fromName} pediu ajustes no projeto "${projectTitle}". Veja a justificativa e reenvie quando estiver pronto.`)),
  }),
  meeting_scheduled: ({ projectTitle, fromName, startsAt, joinUrl, url, settingsUrl }) => ({
    subject: `Reunião de mentoria: ${projectTitle}`,
    element: h(Layout, { preview: `Encontro em ${fmtDate(startsAt)}`, title: "Reunião de mentoria agendada", actionUrl: joinUrl, actionLabel: "Entrar na sala", settingsUrl },
      paragraph(`${fromName} agendou um encontro sobre o projeto "${projectTitle}" para ${fmtDate(startsAt)} (horário de Brasília).`),
      paragraph("O convite está anexado (.ics) para você adicionar à sua agenda."),
      h(Text, { style: styles.muted }, `Projeto: ${url}`)),
  }),
  meeting_reminder: ({ projectTitle, startsAt, window, joinUrl, settingsUrl }) => ({
    subject: window === "1h" ? `Sua mentoria começa em 1 hora` : `Lembrete: mentoria amanhã`,
    element: h(Layout, { preview: `Encontro em ${fmtDate(startsAt)}`, title: window === "1h" ? "Sua mentoria começa em 1 hora" : "Sua mentoria é amanhã", actionUrl: joinUrl, actionLabel: "Entrar na sala", settingsUrl },
      paragraph(`Encontro sobre o projeto "${projectTitle}" em ${fmtDate(startsAt)} (horário de Brasília).`)),
  }),
  weekly_digest: ({ items, url, settingsUrl }) => ({
    subject: `Seu resumo da semana no WitHub`,
    element: h(Layout, { preview: `${items.length} novidade${items.length === 1 ? "" : "s"} nos seus projetos`, title: "Resumo da semana", actionUrl: url, actionLabel: "Abrir o WitHub", settingsUrl },
      paragraph("Estas novidades chegaram enquanto você já tinha recebido um e-mail do mesmo tipo na última hora:"),
      ...items.slice(0, 20).map((text, i) => h(Text, { key: i, style: styles.item }, `• ${text}`))),
  }),
};

export async function renderEmail(name, data) {
  const template = templates[name];
  if (!template) throw new Error(`Template de e-mail desconhecido: ${name}`);
  const { subject, element } = template(data);
  const [html, text] = await Promise.all([render(element), render(element, { plainText: true })]);
  return { subject, html, text };
}
