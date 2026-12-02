// Tela mostrada quando um erro inesperado derruba a interface (capturado pelo Sentry).
export default function ErrorFallback() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-cloud p-6 text-center">
      <div>
        <h1 className="page-title">Algo deu errado</h1>
        <p className="page-sub">Recarregue a página. Se o problema continuar, tente de novo em alguns minutos.</p>
        <button type="button" onClick={() => window.location.reload()} className="btn-primary mt-6">Recarregar a página</button>
      </div>
    </main>
  );
}
