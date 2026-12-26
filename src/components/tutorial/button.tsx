"use client";

import { Button } from "../ui/controls";
import { openTutorial } from "./store";

export const TutorialButton = () => <Button look="quiet" onClick={openTutorial}>Ver o tutorial</Button>;
