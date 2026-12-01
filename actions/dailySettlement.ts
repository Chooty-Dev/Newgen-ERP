"use server";

import { auth } from "@/auth";
import connectDB from "@/lib/mongodb";
import { isAdmin } from "@/lib/rbac";
import { sanitizeInput } from "@/lib/sanitize";
import { logAuditEvent } from "@/lib/audit";
import { Shop } from "@/models/Shop";
import { BankAccount } from "@/models/BankAccount";
import { PettyCashAccount } from "@/models/PettyCashAccount";
import { FinanceRecord } from "@/models/FinanceRecord";
import { Category } from "@/models/Category";
import { DailySettlement } from "@/models/DailySettlement";
import { getShopCashBalance, recalculateShopRunningBalance } from "@/lib/balance";
import { recordDailySettlementSchema } from "@/schemas/dailySettlement";
import mongoose from "mongoose";
import { revalidatePath } from "next/cache";

async function getOrCreatePettyCashAccount() {
  let account = await PettyCashAccount.findOne();
  if (!account) {
    account = await PettyCashAccount.create({
      name: "Central Petty Cash Fund",
      currentBalance: 0,
      initialFloat: 0,
    });
  }
  return account;
}

export async function getDailySettlementHistoryAction(shopId: string) {
  const session = await auth();
  if (!session?.user?.id || !isAdmin(session.user as any)) {
    return { success: false, error: "Unauthorized. Admin privileges required." };
  }

  try {
    await connectDB();

    if (!mongoose.Types.ObjectId.isValid(shopId)) {
      return { success: false, error: "Invalid shop ID" };
    }

    const shop = await Shop.findById(shopId).select("name code type").lean();
    if (!shop) {
      return { success: false, error: "Shop not found" };
    }

    // 1. Current physical cash in drawer for this shop
    const currentCashBalance = await getShopCashBalance(shopId);

    // 2. Fetch active bank accounts
    const bankAccounts = await BankAccount.find({
      isActive: true,
      isDeleted: { $ne: true },
    })
      .select("_id bankName accountName accountNumber branch currentBalance")
      .sort({ bankName: 1 })
      .lean();

    // 3. Fetch settlement history for this shop
    const settlements = await DailySettlement.find({ shop: shopId })
      .populate("bankAccount", "bankName accountName accountNumber")
      .populate("settledBy", "name email")
      .sort({ date: -1, createdAt: -1 })
      .lean();

    // 4. Summaries
    let totalSettled = 0;
    let totalToPettyCash = 0;
    let totalToBank = 0;
    let totalToHandover = 0;

    for (const s of settlements) {
      totalSettled += s.transferAmount || 0;
      if (s.destinationType === "PETTY_CASH") {
        totalToPettyCash += s.transferAmount || 0;
      } else if (s.destinationType === "BANK_ACCOUNT") {
        totalToBank += s.transferAmount || 0;
      } else if (s.destinationType === "PHYSICAL_HANDOVER") {
        totalToHandover += s.transferAmount || 0;
      }
    }

    const defaultRetainedFloat = 4000;
    const suggestedTransferAmount = Math.max(0, currentCashBalance - defaultRetainedFloat);

    // 5. Unsettled cross-branch cash collections held by this shop
    const unsettledCrossRecords = await FinanceRecord.find({
      $or: [
        { collectingShop: shopId },
        { shop: shopId, isCrossBranchPayment: true, beneficiaryShop: { $ne: shopId } },
      ],
      isCrossBranchPayment: true,
      interBranchSettlementStatus: "UNSETTLED",
      isDeleted: { $ne: true },
      status: { $ne: "REJECTED" },
    })
      .populate("beneficiaryShop", "name code")
      .lean();

    let unsettledCrossAmount = 0;
    const unsettledCrossBreakdownMap: Record<
      string,
      { shopId: string; shopName: string; shopCode: string; count: number; totalAmount: number }
    > = {};

    for (const r of unsettledCrossRecords) {
      const amt = r.approvedAmount ?? r.amount ?? 0;
      unsettledCrossAmount += amt;
      const bShop: any = r.beneficiaryShop;
      const bId = bShop?._id?.toString() || "unknown";
      if (!unsettledCrossBreakdownMap[bId]) {
        unsettledCrossBreakdownMap[bId] = {
          shopId: bId,
          shopName: bShop?.name || "Other Branch",
          shopCode: bShop?.code || "SHOP",
          count: 0,
          totalAmount: 0,
        };
      }
      unsettledCrossBreakdownMap[bId].count += 1;
      unsettledCrossBreakdownMap[bId].totalAmount += amt;
    }

    return {
      success: true,
      shop: JSON.parse(JSON.stringify(shop)),
      currentCashBalance,
      defaultRetainedFloat,
      suggestedTransferAmount,
      bankAccounts: JSON.parse(JSON.stringify(bankAccounts)),
      settlements: JSON.parse(JSON.stringify(settlements)),
      summary: {
        totalSettled,
        totalToPettyCash,
        totalToBank,
        totalToHandover,
        settlementCount: settlements.length,
        lastSettlementDate: settlements[0]?.date || null,
      },
      unsettledCrossBranch: {
        count: unsettledCrossRecords.length,
        totalAmount: unsettledCrossAmount,
        breakdown: Object.values(unsettledCrossBreakdownMap),
      },
    };
  } catch (error) {
    console.error("Error in getDailySettlementHistoryAction:", error);
    return { success: false, error: "Failed to load daily settlement history." };
  }
}

export async function recordDailyCashSettlementAction(formData: unknown) {
  const session = await auth();
  if (!session?.user?.id || !isAdmin(session.user as any)) {
    return { success: false, error: "Unauthorized. Admin privileges required." };
  }

  const cleanData = sanitizeInput(formData);
  const result = recordDailySettlementSchema.safeParse(cleanData);

  if (!result.success) {
    return {
      success: false,
      error: result.error.issues[0]?.message || "Validation failed",
    };
  }

  const {
    shopId,
    date,
    totalCashBefore,
    retainedFloat,
    transferAmount,
    destinationType,
    bankAccountId,
    reference,
    note,
  } = result.data;

  try {
    await connectDB();

    if (!mongoose.Types.ObjectId.isValid(shopId)) {
      return { success: false, error: "Invalid shop ID" };
    }

    const shop = await Shop.findById(shopId);
    if (!shop) {
      return { success: false, error: "Shop not found" };
    }

    // Verify current cash balance
    const actualCashBalance = await getShopCashBalance(shopId);
    if (actualCashBalance < transferAmount) {
      return {
        success: false,
        error: `Insufficient cash in drawer. Current balance is LKR ${actualCashBalance.toLocaleString()}, but trying to transfer LKR ${transferAmount.toLocaleString()}.`,
      };
    }

    let bankDoc: any = null;
    if (destinationType === "BANK_ACCOUNT") {
      if (!bankAccountId || !mongoose.Types.ObjectId.isValid(bankAccountId)) {
        return { success: false, error: "Please select a valid destination bank account" };
      }
      bankDoc = await BankAccount.findById(bankAccountId);
      if (!bankDoc || !bankDoc.isActive || bankDoc.isDeleted) {
        return { success: false, error: "Selected bank account is invalid or inactive" };
      }
    }

    const settlementDate = new Date(date);
    const dateFormatted = settlementDate.toISOString().split("T")[0];
    const generatedRef = reference?.trim() || `SETTLE-${Date.now().toString().slice(-6)}`;

    // Optional category lookup
    const transferCat = await Category.findOne({
      name: { $regex: "Transfer|Settlement|Petty Cash|Bank", $options: "i" },
    }).lean();

    // 1. Credit the destination
    let destFinanceRecordId: mongoose.Types.ObjectId | null = null;

    if (destinationType === "PETTY_CASH") {
      const pettyCash = await getOrCreatePettyCashAccount();
      pettyCash.currentBalance += transferAmount;
      await pettyCash.save();

      const pettyRecord = await FinanceRecord.create({
        date: settlementDate,
        shop: shop._id,
        category: transferCat?._id || null,
        paymentMethod: "PETTY_CASH",
        billNumber: `PC-${generatedRef}`,
        reason: `Daily Cash Float Settlement from ${shop.name} (Retained Float: LKR ${retainedFloat.toLocaleString()})`,
        amount: transferAmount,
        approvedAmount: transferAmount,
        type: "INCOME",
        isDailySettlement: true,
        status: "APPROVED",
        reviewedBy: session.user.id,
        reviewedAt: new Date(),
        reviewRemarks: `Auto-recorded daily settlement float sweep from ${shop.name}`,
        createdBy: session.user.id,
      });
      destFinanceRecordId = pettyRecord._id;
    } else if (destinationType === "BANK_ACCOUNT" && bankDoc) {
      bankDoc.currentBalance += transferAmount;
      await bankDoc.save();

      const bankRecord = await FinanceRecord.create({
        date: settlementDate,
        shop: shop._id,
        bankAccount: bankDoc._id,
        category: transferCat?._id || null,
        paymentMethod: "BANK_TRANSFER",
        billNumber: `DEP-${generatedRef}`,
        reason: `Daily Cash Float Settlement from ${shop.name} to ${bankDoc.bankName} (${bankDoc.accountNumber})`,
        amount: transferAmount,
        approvedAmount: transferAmount,
        type: "INCOME",
        isDailySettlement: true,
        status: "APPROVED",
        reviewedBy: session.user.id,
        reviewedAt: new Date(),
        reviewRemarks: `Auto-recorded daily settlement deposit from ${shop.name}`,
        createdBy: session.user.id,
      });
      destFinanceRecordId = bankRecord._id;
    }

    // 2. Manage the shop's physical cash drawer:
    // When retainedFloat > 0:
    // - Debit shop drawer by (transferAmount + retainedFloat)
    // - Credit shop drawer with retained opening float (+retainedFloat, isOpeningFloat: true)
    // Net cash transferred out of drawer = transferAmount (credited to Petty Cash / Bank)
    // Retained float in drawer = retainedFloat
    // Opening float record is formally saved, approved, and active for this date!
    const destName = destinationType === "PETTY_CASH"
      ? "Central Petty Cash"
      : destinationType === "BANK_ACCOUNT"
      ? `${bankDoc?.bankName} (${bankDoc?.accountNumber})`
      : "Physical Handover";

    let floatRec: any = null;
    let shopExpenseAmount = transferAmount;

    if (retainedFloat > 0) {
      shopExpenseAmount = transferAmount + retainedFloat;

      let floatCategory = await Category.findOne({
        name: { $regex: /^daily opening float|^opening float/i },
        isActive: true,
      });
      if (!floatCategory) {
        floatCategory = await Category.create({
          name: "Daily Opening Float",
          description: "Initial cash float kept in the counter drawer at shop opening",
          type: "INCOME",
          colorToken: "chart-1",
          isActive: true,
        });
      }

      const startOfDay = new Date(settlementDate);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(settlementDate);
      endOfDay.setHours(23, 59, 59, 999);

      const dateStr = settlementDate.toISOString().slice(0, 10).replace(/-/g, "");
      const floatTime = new Date(settlementDate);
      floatTime.setHours(0, 0, 1, 0);

      floatRec = await FinanceRecord.findOne({
        shop: shop._id,
        isOpeningFloat: true,
        date: { $gte: startOfDay, $lte: endOfDay },
        isDeleted: { $ne: true },
      });

      if (floatRec) {
        floatRec.amount = retainedFloat;
        floatRec.approvedAmount = retainedFloat;
        floatRec.reason = `Daily Opening Cash Float - ${shop.name} (${shop.code}) [Retained via Settlement ${generatedRef}]`;
        floatRec.reviewedBy = session.user.id;
        floatRec.reviewedAt = new Date();
        await floatRec.save();
      } else {
        floatRec = await FinanceRecord.create({
          shop: shop._id,
          category: floatCategory._id,
          date: floatTime,
          billNumber: `FLOAT-${shop.code}-${dateStr}`,
          reason: `Daily Opening Cash Float - ${shop.name} (${shop.code}) [Retained via Settlement ${generatedRef}]`,
          amount: retainedFloat,
          approvedAmount: retainedFloat,
          type: "INCOME",
          paymentMethod: "CASH",
          isOpeningFloat: true,
          status: "APPROVED",
          isLocked: true,
          createdBy: session.user.id,
          reviewedBy: session.user.id,
          reviewedAt: new Date(),
          reviewRemarks: `Auto-recorded opening float from daily settlement (${generatedRef})`,
        });
      }
    }

    const shopExpenseRecord = await FinanceRecord.create({
      date: settlementDate,
      shop: shop._id,
      category: transferCat?._id || null,
      paymentMethod: "CASH",
      billNumber: generatedRef,
      reason: `Daily Cash Float Settlement - Retained Float: LKR ${retainedFloat.toLocaleString()} | Swept to ${destName}${note ? ` | Note: ${note}` : ""}`,
      amount: shopExpenseAmount,
      approvedAmount: shopExpenseAmount,
      type: "EXPENSE",
      isDailySettlement: true,
      status: "APPROVED",
      reviewedBy: session.user.id,
      reviewedAt: new Date(),
      reviewRemarks: `Auto-recorded daily settlement sweep to ${destName}`,
      createdBy: session.user.id,
    });

    // 3. Auto-settle any unsettled cross-branch collections collected by this shop up to this date
    const startOfDay = new Date(settlementDate);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(settlementDate);
    endOfDay.setHours(23, 59, 59, 999);

    const unsettledCrossBranchToSettle = await FinanceRecord.find({
      $or: [
        { collectingShop: shop._id },
        { shop: shop._id, isCrossBranchPayment: true, beneficiaryShop: { $ne: shop._id } },
      ],
      isCrossBranchPayment: true,
      interBranchSettlementStatus: "UNSETTLED",
      isDeleted: { $ne: true },
      status: { $ne: "REJECTED" },
      date: { $lte: endOfDay },
    });

    let settledInterBranchAmount = 0;
    const settledInterBranchIds: mongoose.Types.ObjectId[] = [];
    const affectedBeneficiaryShops = new Set<string>();

    if (unsettledCrossBranchToSettle.length > 0) {
      const interBranchSettlementType =
        destinationType === "BANK_ACCOUNT"
          ? "DEPOSITED_TO_BANK"
          : destinationType === "PETTY_CASH"
          ? "PETTY_CASH_TRANSFER"
          : "HANDOVER_TO_BRANCH";

      for (const rec of unsettledCrossBranchToSettle) {
        const amt = rec.approvedAmount ?? rec.amount ?? 0;
        settledInterBranchAmount += amt;
        settledInterBranchIds.push(rec._id);
        if (rec.beneficiaryShop) {
          affectedBeneficiaryShops.add(rec.beneficiaryShop.toString());
        }
      }

      await FinanceRecord.updateMany(
        { _id: { $in: settledInterBranchIds } },
        {
          $set: {
            interBranchSettlementStatus: "SETTLED",
            settledAt: settlementDate,
            settledBy: new mongoose.Types.ObjectId(session.user.id),
            settlementType: interBranchSettlementType,
            settlementReference: generatedRef,
            settlementNote: `Auto-settled via Daily Settlement (${generatedRef}) - Swept to ${destName}`,
            ...(destinationType === "BANK_ACCOUNT" && bankDoc ? { bankAccount: bankDoc._id } : {}),
          },
        }
      );
    }

    // 4. Create DailySettlement record
    const dailySettlement = await DailySettlement.create({
      shop: shop._id,
      date: settlementDate,
      totalCashBefore: actualCashBalance,
      retainedFloat,
      transferAmount,
      destinationType,
      bankAccount: bankDoc ? bankDoc._id : null,
      financeRecord: shopExpenseRecord._id,
      destinationFinanceRecord: destFinanceRecordId,
      openingFloatFinanceRecord: floatRec ? floatRec._id : null,
      settledInterBranchRecords: settledInterBranchIds,
      settledInterBranchAmount: settledInterBranchAmount,
      reference: generatedRef,
      note: note || "",
      settledBy: session.user.id,
    });

    // 5. Recalculate shop running balances
    await recalculateShopRunningBalance(shop._id, settlementDate);

    for (const bShopId of affectedBeneficiaryShops) {
      await recalculateShopRunningBalance(bShopId, settlementDate);
    }

    // 6. Audit Log
    await logAuditEvent({
      action: "DAILY_CASH_SETTLEMENT",
      actorId: session.user.id,
      targetType: "DailySettlement",
      targetId: dailySettlement._id,
      metadata: {
        shopId: shop._id.toString(),
        shopName: shop.name,
        totalCashBefore: actualCashBalance,
        retainedFloat,
        transferAmount,
        destinationType,
        destinationName: destName,
        reference: generatedRef,
        settledInterBranchCount: settledInterBranchIds.length,
        settledInterBranchAmount,
      },
    });

    const interBranchNotice = settledInterBranchIds.length > 0
      ? ` Also auto-settled ${settledInterBranchIds.length} inter-branch collection(s) (LKR ${settledInterBranchAmount.toLocaleString()}) for other branches.`
      : "";

    revalidatePath("/dashboard/staff/finances");
    revalidatePath("/dashboard/staff/dashboard");
    revalidatePath("/dashboard/admin/shops");
    revalidatePath(`/dashboard/admin/shops/${shop._id}`);

    return {
      success: true,
      message: destinationType === "PHYSICAL_HANDOVER"
        ? `Successfully recorded physical handover of LKR ${transferAmount.toLocaleString()}. Retained float in drawer is LKR ${retainedFloat.toLocaleString()}.${interBranchNotice}`
        : `Successfully settled LKR ${transferAmount.toLocaleString()} to ${destName}. Retained float in drawer is LKR ${retainedFloat.toLocaleString()}.${interBranchNotice}`,
    };
  } catch (error) {
    console.error("Error recording daily settlement:", error);
    return { success: false, error: "Failed to record daily cash settlement." };
  }
}
