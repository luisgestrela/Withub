// JSON-LD (schema.org): a pessoa e um CreativeWork por projeto, com o link de verificação.
export function buildJsonLd(data) {
  const { owner, content, pageUrl } = data;
  const person = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: owner.name,
    url: pageUrl,
    ...(owner.institution ? { affiliation: { "@type": "EducationalOrganization", name: owner.institution } } : {}),
    ...(content?.resumo?.text ? { description: content.resumo.text } : {}),
    knowsAbout: (content?.competencias || []).flatMap((g) => g.itens).slice(0, 30),
  };
  const works = (content?.projetos || []).map((p) => ({
    "@context": "https://schema.org",
    "@type": "CreativeWork",
    name: p.titulo,
    ...(p.descricao ? { description: p.descricao } : {}),
    creator: { "@type": "Person", name: owner.name },
    ...(p.fatos?.publicadoEm ? { datePublished: p.fatos.publicadoEm } : {}),
    ...(p.fatos?.licenca?.verifyUrl ? { url: p.fatos.licenca.verifyUrl, identifier: p.fatos.licenca.codigo } : {}),
  }));
  return [person, ...works];
}
