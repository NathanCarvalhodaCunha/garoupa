"use server";

import { z } from "zod";
import * as s from "../schemas";
import { resetData, updatePreferences } from "../services/preferences";
import { restoreBackup } from "../services/restore";
import { loadSample } from "../services/sample";
import { action } from "./run";

export const savePreferences = action(s.preferencesInput, (ctx, values) => updatePreferences(ctx, values));
export const startSample = action(z.object({}), (ctx) => loadSample(ctx));
export const bringCopy = action(s.copyInput, (ctx, { text }) => restoreBackup(ctx, text));
export const startOver = action(z.object({}), (ctx) => resetData(ctx));
