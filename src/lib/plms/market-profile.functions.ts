import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { database, recordActivity, requireUser } from "./database.server";
import { STALL_OWNERSHIPS } from "./model";

// This replaces a raw `insert into plms.market_profiles` that ran from inside the loan form's
// submit handler, via a dynamic import of database.server. In the browser there is no
// DATABASE_URL and no Postgres driver, so that call threw on every submission and no market
// profile was ever saved.

const marketProfileInput = z.object({
  customer_id: z.uuid("Select a customer."),
  market_name: z.string().trim().min(1, "Enter the market name.").max(160),
  stall_number: z.string().trim().max(60).optional(),
  stall_location: z.string().trim().max(200).optional(),
  products_sold: z.string().trim().min(1, "Enter what the applicant sells.").max(300),
  years_in_market: z.number().int().min(0).max(100).optional(),
  stall_ownership: z.enum(STALL_OWNERSHIPS).optional(),
  market_days: z.string().trim().max(120).optional(),
  daily_sales: z.number().nonnegative().max(99_999_999_999).optional(),
  weekly_sales: z.number().nonnegative().max(99_999_999_999).optional(),
  weekly_profit: z.number().nonnegative().max(99_999_999_999).optional(),
  has_other_business: z.boolean().default(false),
  other_business_details: z.string().trim().max(500).optional(),
});

export type MarketProfileInput = z.infer<typeof marketProfileInput>;

export const saveMarketProfileFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => marketProfileInput.parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(["loan_officer", "loan_manager"]);
    const sql = database();
    await sql.begin(async (transaction) => {
      const customers = await transaction<{ id: string }[]>`
        select id::text as id from plms.customers where id=${data.customer_id}::uuid
      `;
      if (!customers[0]) throw new Error("Customer not found.");

      await transaction`
        insert into plms.market_profiles (
          customer_id, market_name, stall_number, stall_location, products_sold,
          years_in_market, stall_ownership, market_days, daily_sales, weekly_sales,
          weekly_profit, has_other_business, other_business_details
        )
        values (
          ${data.customer_id}::uuid, ${data.market_name}, ${data.stall_number ?? null},
          ${data.stall_location ?? null}, ${data.products_sold}, ${data.years_in_market ?? null},
          ${data.stall_ownership ?? null}, ${data.market_days ?? null},
          ${data.daily_sales ?? null}, ${data.weekly_sales ?? null}, ${data.weekly_profit ?? null},
          ${data.has_other_business}, ${data.other_business_details ?? null}
        )
        on conflict (customer_id) do update set
          market_name=excluded.market_name,
          stall_number=excluded.stall_number,
          stall_location=excluded.stall_location,
          products_sold=excluded.products_sold,
          years_in_market=excluded.years_in_market,
          stall_ownership=excluded.stall_ownership,
          market_days=excluded.market_days,
          daily_sales=excluded.daily_sales,
          weekly_sales=excluded.weekly_sales,
          weekly_profit=excluded.weekly_profit,
          has_other_business=excluded.has_other_business,
          other_business_details=excluded.other_business_details,
          updated_at=now()
      `;
      await recordActivity(
        transaction,
        user.id,
        "market_profile.save",
        "customer",
        data.customer_id,
      );
    });
    return { ok: true };
  });

export const getMarketProfileFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => z.object({ customer_id: z.uuid("Invalid customer") }).parse(data))
  .handler(async ({ data }) => {
    await requireUser(["loan_officer", "loan_manager", "management"]);
    const sql = database();
    const rows = await sql<
      {
        customer_id: string;
        market_name: string;
        stall_number: string | null;
        stall_location: string | null;
        products_sold: string;
        years_in_market: number | null;
        stall_ownership: string | null;
        market_days: string | null;
        daily_sales: number | null;
        weekly_sales: number | null;
        weekly_profit: number | null;
        has_other_business: boolean;
        other_business_details: string | null;
        created_at: string;
        updated_at: string;
      }[]
    >`
      select customer_id::text, market_name, stall_number, stall_location, products_sold,
             years_in_market, stall_ownership, market_days, daily_sales::float8,
             weekly_sales::float8, weekly_profit::float8, has_other_business,
             other_business_details, created_at::text, updated_at::text
      from plms.market_profiles
      where customer_id=${data.customer_id}::uuid
    `;
    return rows[0] ?? null;
  });
