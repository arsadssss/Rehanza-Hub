import { sql } from '@/lib/db';
import { NextResponse } from 'next/server';
import { getInventoryDataset } from '@/lib/inventory/inventory-service';

export const revalidate = 0;

export async function GET(request: Request) {
  try {
    const accountId = request.headers.get("x-account-id");
    // "all" = dono account combined (dashboard header switcher hatne ke baad,
    // Sir 17 Dec 2026). Account-wise callers pehle jaise hi chalte hain.
    const allAccounts = accountId === "all";
    // Optional range (additive): fromDate/toDate YYYY-MM-DD scope the
    // payment/expense totals (dashboard home shows Last 7 Days).
    const { searchParams } = new URL(request.url);
    const dateRe = /^\d{4}-\d{2}-\d{2}$/;
    const fromRaw = searchParams.get('fromDate');
    const toRaw = searchParams.get('toDate');
    const fromDate = fromRaw && dateRe.test(fromRaw) ? fromRaw : null;
    const toDate = toRaw && dateRe.test(toRaw) ? toRaw : null;
    if (!accountId) {
      return NextResponse.json({ success: false, message: "Account not selected" }, { status: 400 });
    }

    // Resolve account name to accurately segment task group workflows (e.g. 'Rehanza' vs 'Cosmetics')
    const accountRow = allAccounts
      ? []
      : await sql`SELECT name FROM accounts WHERE id = ${accountId} LIMIT 1;`.catch(() => []);
    const accountName = accountRow[0]?.name || 'Rehanza';

    // Parallel execution of all required dashboard datasets
    const [
      orderSummary,
      returnSummary,
      productCosts,
      topSellingRes,
      payoutRes,
      inventoryDataset,
      taskProgressRes,
      trackRecordRes,
      expenseRes
    ] = await Promise.all([
      // Total Units and Gross Revenue
      sql`
        SELECT 
          COUNT(id)::int as total_orders,
          COALESCE(SUM(quantity), 0)::int as total_units,
          COALESCE(SUM(total_amount), 0)::numeric as gross_revenue
        FROM orders 
        WHERE (${allAccounts}::boolean OR account_id::text = ${accountId}) AND is_deleted = false
      `,
      // Total Return Units and Total Return Loss
      sql`
        SELECT 
          COALESCE(SUM(quantity), 0)::int as return_units,
          COALESCE(SUM(total_loss), 0)::numeric as return_loss
        FROM returns 
        WHERE (${allAccounts}::boolean OR account_id::text = ${accountId}) AND is_deleted = false
      `,
      // Total Cost of Goods Sold (for Net Profit)
      sql`
        SELECT COALESCE(SUM(o.quantity * p.cost_price), 0)::numeric as total_cost
        FROM orders o
        JOIN product_variants pv ON o.variant_id = pv.id
        JOIN allproducts p ON pv.product_id = p.id
        WHERE (${allAccounts}::boolean OR o.account_id::text = ${accountId}) AND o.is_deleted = false
      `,
      // Top Selling Products - Top 7
      sql`
        SELECT 
          p.product_name,
          pv.variant_sku,
          SUM(o.total_amount)::numeric as total_revenue,
          SUM(o.quantity)::int as total_units_sold
        FROM orders o
        JOIN product_variants pv ON o.variant_id = pv.id
        JOIN allproducts p ON pv.product_id = p.id
        WHERE (${allAccounts}::boolean OR o.account_id::text = ${accountId}) AND o.is_deleted = false
        GROUP BY p.product_name, pv.variant_sku
        ORDER BY total_units_sold DESC
        LIMIT 7
      `,
      // Total Payment Received from platform settlements (Authoritative Payments source)
      sql`
        SELECT COALESCE(SUM(amount), 0)::numeric as total
        FROM platform_payouts
        WHERE (${allAccounts}::boolean OR account_id::text = ${accountId}) AND is_deleted = false
          AND (${fromDate}::date IS NULL OR payout_date >= ${fromDate}::date)
          AND (${toDate}::date IS NULL OR payout_date <= ${toDate}::date)
      `,
      // Total Inventory Value using authoritative Inventory dataset (identical to Inventory page)
      (async () => {
        try {
          if (!allAccounts) return await getInventoryDataset(accountId as string);
          const accs = await sql`SELECT id FROM accounts`.catch(() => []);
          const sets = await Promise.all(
            accs.map((a: any) => getInventoryDataset(String(a.id)).catch(() => null))
          );
          const totalInventoryValue = sets.reduce(
            (sum: number, d: any) => sum + Number(d?.summary?.totalInventoryValue || 0),
            0
          );
          return { summary: { totalInventoryValue } } as any;
        } catch (err) {
          console.error("Dashboard inventory dataset error:", err);
          return { summary: { totalInventoryValue: 0 } } as any;
        }
      })(),
      // Active Task progress counts matching the current account workflow
      sql`
        SELECT status, task_group
        FROM tasks
        WHERE is_deleted = false AND (task_group ILIKE ${accountName} OR task_group ILIKE 'Fashion' OR task_group IS NULL)
      `.catch(() => []),
      // Team Performance Track Record
      sql`
        SELECT 
          u.name AS user_name,
          t.created_by,
          COUNT(t.id)::int AS total_tasks,
          COUNT(t.id) FILTER (WHERE t.status = 'Pending')::int AS pending,
          COUNT(t.id) FILTER (WHERE t.status = 'In Progress')::int AS in_progress,
          COUNT(t.id) FILTER (WHERE t.status = 'Completed')::int AS completed
        FROM tasks t
        JOIN users u ON t.created_by = u.id
        WHERE t.is_deleted = false
        GROUP BY u.name, t.created_by
        ORDER BY total_tasks DESC
      `,
      // Total Business Expenses (for Net Cash Flow)
      sql`
        SELECT COALESCE(SUM(amount), 0)::numeric as total
        FROM business_expenses
        WHERE is_deleted = false
          AND (${fromDate}::date IS NULL OR expense_date >= ${fromDate}::date)
          AND (${toDate}::date IS NULL OR expense_date <= ${toDate}::date)
      `
    ]);

    // Secondary Calculations
    const unitsSold = Number(orderSummary[0]?.total_units || 0);
    const revenue = Number(orderSummary[0]?.gross_revenue || 0);
    const returnUnits = Number(returnSummary[0]?.return_units || 0);
    const returnLoss = Number(returnSummary[0]?.return_loss || 0);
    const cogs = Number(productCosts[0]?.total_cost || 0);

    const netProfit = revenue - cogs - returnLoss;
    const returnRate = unitsSold > 0 ? (returnUnits / unitsSold) * 100 : 0;

    const summary = {
      total_orders: Number(orderSummary[0]?.total_orders || 0),
      total_units: unitsSold,
      gross_revenue: revenue,
      net_profit: netProfit,
      return_rate: returnRate,
    };

    // Task progress calculation reflecting actual active tasks
    const currentTasks = (taskProgressRes || []).filter((t: any) =>
      allAccounts ||
      !t.task_group ||
      t.task_group.toLowerCase() === accountName.toLowerCase() ||
      (accountName.toLowerCase() === 'rehanza' && t.task_group.toLowerCase() === 'fashion') ||
      t.task_group.toLowerCase() === 'fashion'
    );
    const taskTotal = currentTasks.length;
    const taskCompleted = currentTasks.filter((t: any) => t.status === 'Completed').length;
    const activeTasksCount = currentTasks.filter((t: any) => t.status !== 'Completed').length;

    const taskProgress = {
      fashion: {
        total: taskTotal,
        completed: taskCompleted,
        percentage: taskTotal > 0 ? (taskCompleted / taskTotal) * 100 : 0
      },
      overall: {
        total: taskTotal,
        completed: taskCompleted,
        active: activeTasksCount
      },
      activeTasks: activeTasksCount
    };

    const totalPaymentReceived = Number(payoutRes[0]?.total || 0);
    const totalExpenses = Number(expenseRes[0]?.total || 0);
    const netCashFlow = totalPaymentReceived - totalExpenses;

    return NextResponse.json({
      success: true,
      summary,
      netCashFlow,
      totalPaymentReceived,
      totalExpenses,
      inventoryValue: Number(inventoryDataset?.summary?.totalInventoryValue || 0),
      activeTasks: activeTasksCount,
      taskProgress,
      trackRecord: (trackRecordRes || []).map((t: any) => ({
        user_name: t.user_name,
        created_by: t.created_by,
        total_tasks: Number(t.total_tasks),
        pending: Number(t.pending),
        in_progress: Number(t.in_progress),
        completed: Number(t.completed)
      })),
      topSellingProducts: topSellingRes.map((p: any) => ({
        ...p,
        total_revenue: Number(p.total_revenue),
        total_units_sold: Number(p.total_units_sold)
      })),
      liveOrders: { pending: 0, readyToShip: 0 },
      platformPerformance: [],
      ordersReturnsData: [],
      recentOrders: []
    });

  } catch (error: any) {
    console.error("Dashboard API Error:", error);
    return NextResponse.json({ success: false, message: "Failed to fetch dashboard data", error: error.message }, { status: 500 });
  }
}
