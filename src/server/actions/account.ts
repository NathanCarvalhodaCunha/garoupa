"use server";

import { z } from "zod";
import * as s from "../schemas";
import { finishTutorial, resetData, updatePreferences } from "../services/preferences";
import { restoreBackup } from "../services/restore";
import { loadSample, prepareTutorial } from "../services/sample";
import { action } from "./run";

export const savePreferences = action(s.preferencesInput, (ctx, values) => updatePreferences(ctx, values));
export const startSample = action(z.object({}), (ctx) => loadSample(ctx));
export const bringCopy = action(s.copyInput, (ctx, { text }) => restoreBackup(ctx, text));
export const startOver = action(z.object({}), (ctx) => resetData(ctx));
export const beginTutorial = action(z.object({}), (ctx) => prepareTutorial(ctx));
export const endTutorial = action(z.object({ clear: z.boolean() }), (ctx, { clear }) => finishTutorial(ctx, clear));
