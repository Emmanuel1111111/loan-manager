import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { database, recordActivity, requireUser } from "./database.server";
import type { Role } from "./model";
import {
  MAX_DOCUMENT_BYTES,
  hasValidDocumentSignature,
  isDocumentMimeType,
} from "./document-validation";

// Scanned documents are identity papers, bank statements and signed agreements. Reading them is
// limited to the roles whose work needs them; this was previously any signed-in account, so an
// accounts officer or management login could enumerate Ghana Card scans by UUID.
const CAN_READ_DOCUMENTS: readonly Role[] = ["loan_officer", "loan_manager"];
const CAN_WRITE_DOCUMENTS: readonly Role[] = ["loan_officer", "loan_manager"];

const recordRef = z.object({
  kind: z.enum(["customer", "loan"]),
  id: z.uuid("Invalid record ID"),
});

export const listDocumentsFn = createServerFn({ method: "GET" })
  .validator((data: unknown) => recordRef.parse(data))
  .handler(async ({ data }) => {
    await requireUser(CAN_READ_DOCUMENTS);
    const sql = database();
    return data.kind === "customer"
      ? await sql<
          {
            id: string;
            file_name: string;
            mime_type: string;
            file_size: number;
            created_at: string;
          }[]
        >`
          select id::text,file_name,mime_type,file_size,created_at::text
          from plms.documents where customer_id=${data.id}::uuid order by created_at desc
        `
      : await sql<
          {
            id: string;
            file_name: string;
            mime_type: string;
            file_size: number;
            created_at: string;
          }[]
        >`
          select id::text,file_name,mime_type,file_size,created_at::text
          from plms.documents where loan_id=${data.id}::uuid order by created_at desc
        `;
  });

export const uploadDocumentFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    recordRef
      .extend({
        fileName: z.string().min(1, "Document filename is required.").max(255),
        mimeType: z
          .string()
          .refine(isDocumentMimeType, "Upload a PDF, JPEG or PNG document."),
        base64: z
          .string()
          .max(
            Math.ceil((MAX_DOCUMENT_BYTES * 4) / 3) + 8,
            "Document must be 5 MB or smaller.",
          ),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(CAN_WRITE_DOCUMENTS);
    const content = Buffer.from(data.base64, "base64");
    if (content.length === 0 || content.length > MAX_DOCUMENT_BYTES)
      throw new Error("Document must be between 1 byte and 5 MB.");
    if (!isDocumentMimeType(data.mimeType))
      throw new Error("Upload a PDF, JPEG or PNG document.");
    if (!hasValidDocumentSignature(data.mimeType, content))
      throw new Error("The file contents do not match the selected document type.");

    const fileName = Array.from(data.fileName, (character) => {
      const code = character.charCodeAt(0);
      return character === "/" || character === "\\" || code < 32 || code === 127 ? "_" : character;
    })
      .join("")
      .slice(0, 180);
    if (!fileName.trim()) throw new Error("Document filename is required.");

    const sql = database();
    await sql.begin(async (transaction) => {
      const created =
        data.kind === "customer"
          ? await transaction<{ id: string }[]>`
              insert into plms.documents (customer_id,file_name,mime_type,file_size,content,uploaded_by)
              values (${data.id}::uuid,${fileName},${data.mimeType},${content.length},
                      decode(${content.toString("base64")},'base64'),${user.id}::uuid)
              returning id::text as id
            `
          : await transaction<{ id: string }[]>`
              insert into plms.documents (loan_id,file_name,mime_type,file_size,content,uploaded_by)
              values (${data.id}::uuid,${fileName},${data.mimeType},${content.length},
                      decode(${content.toString("base64")},'base64'),${user.id}::uuid)
              returning id::text as id
            `;
      const document = created[0];
      if (!document) throw new Error("Could not save the document.");
      await recordActivity(transaction, user.id, "document.upload", data.kind, data.id);
    });
    return { ok: true };
  });

export const downloadDocumentFn = createServerFn({ method: "GET" })
  .validator((data: unknown) => z.object({ id: z.uuid("Invalid document") }).parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(CAN_READ_DOCUMENTS);
    const sql = database();
    const rows = await sql<{ file_name: string; mime_type: string; content: string }[]>`
      select file_name,mime_type,encode(content,'base64') as content
      from plms.documents where id=${data.id}::uuid
    `;
    const document = rows[0];
    if (!document) throw new Error("Document not found");
    // Reads of identity documents are auditable, not just writes.
    await recordActivity(sql, user.id, "document.download", "document", data.id);
    return document;
  });

export const deleteDocumentFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => z.object({ id: z.uuid("Invalid document") }).parse(data))
  .handler(async ({ data }) => {
    // Removing a record from a loan file is an administrator action.
    const user = await requireUser(["admin"]);
    const sql = database();
    await sql.begin(async (transaction) => {
      const removed = await transaction<{ id: string }[]>`
        delete from plms.documents where id=${data.id}::uuid returning id::text as id
      `;
      if (!removed[0]) throw new Error("Document not found");
      await recordActivity(transaction, user.id, "document.delete", "document", data.id);
    });
    return { ok: true };
  });
