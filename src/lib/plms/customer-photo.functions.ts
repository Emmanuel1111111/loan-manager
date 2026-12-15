import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { database, requireUser } from "./database.server";

export const getCustomerPhotoFn = createServerFn({ method: "GET" })
  .validator((data: unknown) =>
    z.object({ customerId: z.uuid("Invalid customer ID.") }).parse(data),
  )
  .handler(async ({ data }) => {
    // A passport photo identifies a customer, so it is limited to the roles that handle
    // customer files rather than to any signed-in account.
    await requireUser(["loan_officer", "loan_manager"]);
    const sql = database();
    const rows = await sql<{ mime_type: string; base64: string }[]>`
      select mime_type, encode(content,'base64') as base64
      from plms.customer_photos where customer_id=${data.customerId}::uuid
    `;
    const photo = rows[0];
    return photo ? { mimeType: photo.mime_type, base64: photo.base64 } : null;
  });
