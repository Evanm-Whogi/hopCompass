import { syncAtlasProbes } from "@/lib/atlas/sync";
import { internalJob } from "@/lib/internal";

export const maxDuration = 600;

export const POST = internalJob("Atlas probe sync", () => syncAtlasProbes());
