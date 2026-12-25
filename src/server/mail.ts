import { env } from "./env";

/** Envia pelo servidor SMTP configurado. Só existe quando SMTP_URL está definida. */
export async function sendMail(message: { to: string; subject: string; text: string }): Promise<void> {
  const { createTransport } = await import("nodemailer");
  const transport = createTransport(env().SMTP_URL!, {});
  await transport.sendMail({ from: env().EMAIL_FROM, ...message });
}
