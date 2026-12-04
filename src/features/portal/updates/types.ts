import type { Database } from "@/lib/supabase/types";
import type { BuildUpdateContent, PrivateUpdateContent } from "./schemas";

export interface BuildUpdateImage {
  readonly id: string;
  readonly slot: "before" | "after";
  readonly objectPath: string;
  readonly url: string | null;
  readonly altText: string;
}

export interface BuildUpdateRecord {
  readonly id: string;
  readonly importId: string | null;
  readonly projectId: string;
  readonly sequence: number;
  readonly status: "draft" | "published";
  readonly category: Database["public"]["Enums"]["project_update_category"];
  readonly content: BuildUpdateContent;
  readonly clientActionRequired: boolean;
  readonly progressPercent: number | null;
  readonly images: readonly BuildUpdateImage[];
  readonly publishedAt: string | null;
  readonly privateContent: PrivateUpdateContent | null;
}

export interface DeliveryTask {
  readonly id: string;
  readonly title: string;
  readonly position: number;
  /** Relative share of the milestone. Normalized inside the milestone, never across it. */
  readonly weight: number;
  readonly clientVisible: boolean;
  readonly state: Database["public"]["Enums"]["project_task_state"];
}

export interface DeliveryMilestone {
  readonly id: string;
  readonly title: string;
  readonly position: number;
  /** Share of the whole project. Progress is the weighted roll-up of these. */
  readonly weight: number;
  readonly clientVisible: boolean;
  readonly tasks: readonly DeliveryTask[];
}
