import { after } from "next/server";
import { env } from "./env";

type Message = { to: string; subject: string; text: string };

/** Envia pelo servidor SMTP configurado. Só existe quando SMTP_URL está definida. */
async function sendMail(message: Message): Promise<void> {
  const { createTransport } = await import("nodemailer");
  // Os prazos de fábrica passam de dois minutos. Um servidor de e-mail que não responde não merece essa espera.
  const transport = createTransport({ url: env().SMTP_URL, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 });
  await transport.sendMail({ from: env().EMAIL_FROM, ...message });
}

/** Responde primeiro e envia em seguida. Se o envio falhar, o motivo fica no registro do servidor. */
export function sendMailLater(message: Message): void {
  after(() => sendMail(message).catch((error) => console.error("O e-mail não foi enviado:", error)));
}
