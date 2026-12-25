"use client";

import { Failure, type FailureProps } from "@/components/shell/failure";

export default function AppError(props: FailureProps) {
  return <Failure {...props} />;
}
