import type { ProjectIconName } from "../portfolio-content";

/** Stroke paths on a 24-unit grid; none of them is directional, so none mirrors in RTL. */
const paths: Record<ProjectIconName, readonly string[]> = {
  calendar: ["M4 6h16v14H4z", "M4 10h16", "M8 3v5", "M16 3v5", "M9 15l2 2 4-4"],
  bell: ["M5 17h14", "M6 17a6 6 0 0 1 12 0", "M12 8V6", "M10 6h4", "M3 20h18"],
  wallet: ["M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4z", "M4 7l11-3v3", "M15 13h5"],
  pulse: ["M3 12h4l2-5 4 10 2-5h6"],
  siren: ["M7 18v-6a5 5 0 0 1 10 0v6", "M5 18h14v3H5z", "M12 3v2", "M4 7l1.5 1.5", "M20 7l-1.5 1.5"],
  bot: ["M5 9h14v10H5z", "M12 5v4", "M9 14h.01", "M15 14h.01", "M2 13v3", "M22 13v3"],
  home: ["M4 11l8-7 8 7", "M6 10v10h12V10", "M10 20v-5h4v5"],
};

/** A decorative project mark: the visible name next to it is the accessible label. */
export function ProjectIcon({ name }: { readonly name: ProjectIconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
