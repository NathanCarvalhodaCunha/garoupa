import { getAuth } from "@/server/auth";
import { answerAuth } from "@/server/auth-route";

export const POST = (request: Request) => answerAuth(getAuth, request);
