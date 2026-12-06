import { Link } from "react-router-dom";
import { ShieldCheck, Users } from "lucide-react";
import CategoryChip from "../ui/CategoryChip";
import { srcSetOf } from "./srcset";

export default function ProjectCard({ project }) {
  return (
    <Link
      to={`/projeto/${project.id}`}
      className="lift group flex flex-col overflow-hidden card hover:border-line"
    >
      <div className={`zoom relative h-40 bg-navy`}>
        {(project.images?.[0] || project.mediaImg?.[0]) && <img src={project.images?.[0] || project.mediaImg[0]} srcSet={srcSetOf(project.imageVariants?.[0])} sizes="(max-width: 640px) 100vw, 400px" alt={`Capa de ${project.title}`} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />}
        <div className="absolute right-3 top-3">
          <CategoryChip id={project.category} />
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <h3 className="line-clamp-2 font-display text-[17px] font-semibold leading-snug text-ink group-hover:text-blue">
            {project.title}
          </h3>
          <p className="mt-1 text-xs text-muted">{project.institution}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {project.stack.slice(0, 3).map((t) => (
            <span key={t} className="rounded border border-line-soft bg-cloud px-1.5 py-0.5 font-mono-num text-[11px] text-muted">
              {t}
            </span>
          ))}
        </div>
        <div className="mt-auto flex items-center justify-between border-t border-line-soft pt-3 text-xs text-muted">
          <span className="inline-flex items-center gap-1">
            <Users className="h-3.5 w-3.5" /> {project.team.length}
          </span>
          {project.status === "approved" ? (
            <span className="inline-flex items-center gap-1 font-medium text-approved">
              <ShieldCheck className="h-3.5 w-3.5" /> Validado
            </span>
          ) : (
            <span className="text-review">Em revisão</span>
          )}
        </div>
      </div>
    </Link>
  );
}
