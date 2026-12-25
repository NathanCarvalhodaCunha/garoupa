"use client";

import Link from "next/link";
import { Wordmark } from "@/components/brand/logo";
import { Failure, type FailureProps } from "@/components/shell/failure";

export default function RootError(props: FailureProps) {
  return (
    <div className="flex min-h-dvh flex-col px-5 py-6 sm:px-10">
      <Link href="/" className="w-fit rounded-control"><Wordmark /></Link>
      <main className="my-auto"><Failure {...props} /></main>
    </div>
  );
}
