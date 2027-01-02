export function toNumber(val, fallback = 0) {
  if (val === undefined || val === null || val === '') return fallback;
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
}

export function formatVnd(amount, { signed = false } = {}) {
  const rounded = Math.round(toNumber(amount, 0));
  const safeRounded = Object.is(rounded, -0) ? 0 : rounded;
  const absFormatted = new Intl.NumberFormat('vi-VN').format(Math.abs(safeRounded));

  if (safeRounded < 0) return `-${absFormatted}đ`;
  if (signed && safeRounded > 0) return `+${absFormatted}đ`;
  return `${absFormatted}đ`;
}

export function calculateItemTotal(item = {}) {
  const unitPrice = toNumber(item.unit_price, 0);
  const quantity = toNumber(item.quantity, 1);
  const discount = toNumber(item.discount, 0);
  return unitPrice * quantity + discount;
}

export function calculateBillSummary(bill = {}, validMemberIdsSet = null) {
  const items = Array.isArray(bill.items) ? bill.items : [];
  const payerId = String(bill.payer_id || '').trim();
  const hasValidSet = validMemberIdsSet instanceof Set && validMemberIdsSet.size > 0;
  const isValidMember = (id) => Boolean(id) && (!hasValidSet || validMemberIdsSet.has(id));

  const memberShares = {};
  const memberItemBreakdown = {};
  let itemsSubtotal = 0;
  let assignedSubtotal = 0;
  let unassignedCount = 0;

  const ensureMemberEntry = (memberId) => {
    if (memberShares[memberId] === undefined) {
      memberShares[memberId] = 0;
      memberItemBreakdown[memberId] = [];
    }
  };

  const itemResults = items.map((item) => {
    const itemTotal = calculateItemTotal(item);
    itemsSubtotal += itemTotal;

    const rawConsumers = Array.isArray(item.consumers) ? item.consumers : [];
    const seen = new Set();
    const validConsumers = [];
    for (const rawId of rawConsumers) {
      const id = String(rawId || '').trim();
      if (!isValidMember(id) || seen.has(id)) continue;
      seen.add(id);
      validConsumers.push(id);
    }

    const shares = {};
    const weightsObj = item.weights && typeof item.weights === 'object' ? item.weights : {};

    if (validConsumers.length === 0) {
      if (itemTotal !== 0) {
        unassignedCount += 1;
      }
      return {
        id: item.id || '',
        name: item.name || '',
        unit_price: toNumber(item.unit_price, 0),
        quantity: toNumber(item.quantity, 1),
        discount: toNumber(item.discount, 0),
        total: itemTotal,
        consumers: [],
        shares,
        isUnassigned: itemTotal !== 0,
      };
    }

    let totalWeight = 0;
    const resolvedWeights = validConsumers.map((memberId) => {
      const rawW = toNumber(weightsObj[memberId], 1);
      const w = rawW > 0 ? rawW : 1;
      totalWeight += w;
      return { memberId, weight: w };
    });

    if (totalWeight > 0) {
      assignedSubtotal += itemTotal;
      for (const { memberId, weight } of resolvedWeights) {
        const memberAmount = itemTotal * (weight / totalWeight);
        shares[memberId] = memberAmount;
        ensureMemberEntry(memberId);
        memberShares[memberId] += memberAmount;
        memberItemBreakdown[memberId].push({
          billId: bill.id || '',
          storeName: bill.store_name || '',
          itemId: item.id || '',
          itemName: item.name || 'Mặt hàng',
          itemTotal,
          shareAmount: memberAmount,
          weight,
          totalWeight,
          consumerCount: validConsumers.length,
          isAdjustment: false,
        });
      }
    }

    return {
      id: item.id || '',
      name: item.name || '',
      unit_price: toNumber(item.unit_price, 0),
      quantity: toNumber(item.quantity, 1),
      discount: toNumber(item.discount, 0),
      total: itemTotal,
      consumers: validConsumers,
      shares,
      isUnassigned: false,
    };
  });

  const rawExtraDiscount = toNumber(bill.extra_discount, 0);
  const extraDiscount = rawExtraDiscount === 0 ? 0 : -Math.abs(rawExtraDiscount);
  const extraFee = Math.max(0, toNumber(bill.extra_fee, 0));
  const extraDelta = extraDiscount + extraFee;
  const billTotal = itemsSubtotal + extraDelta;

  if (extraDelta !== 0) {
    const participatingIds = Object.keys(memberShares);
    if (assignedSubtotal !== 0 && participatingIds.length > 0) {
      for (const memberId of participatingIds) {
        const ratio = memberShares[memberId] / assignedSubtotal;
        const deltaShare = extraDelta * ratio;
        memberShares[memberId] += deltaShare;
        memberItemBreakdown[memberId].push({
          billId: bill.id || '',
          storeName: bill.store_name || '',
          itemId: `${bill.id || 'bill'}_adj`,
          itemName: 'Giảm giá / Phụ phí bill',
          itemTotal: extraDelta,
          shareAmount: deltaShare,
          weight: ratio,
          totalWeight: 1,
          consumerCount: participatingIds.length,
          isAdjustment: true,
        });
      }
    } else {
      const targetIds =
        participatingIds.length > 0
          ? participatingIds
          : hasValidSet
            ? Array.from(validMemberIdsSet)
            : [];
      if (targetIds.length > 0) {
        const equalDelta = extraDelta / targetIds.length;
        for (const memberId of targetIds) {
          ensureMemberEntry(memberId);
          memberShares[memberId] += equalDelta;
          memberItemBreakdown[memberId].push({
            billId: bill.id || '',
            storeName: bill.store_name || '',
            itemId: `${bill.id || 'bill'}_adj`,
            itemName: 'Giảm giá / Phụ phí bill',
            itemTotal: extraDelta,
            shareAmount: equalDelta,
            weight: 1,
            totalWeight: targetIds.length,
            consumerCount: targetIds.length,
            isAdjustment: true,
          });
        }
      }
    }
  }

  return {
    billId: bill.id || '',
    payerId,
    itemsSubtotal,
    extraDiscount,
    extraFee,
    billTotal,
    memberShares,
    memberItemBreakdown,
    itemResults,
    unassignedCount,
  };
}

export function simplifyDebts(memberSummaries = []) {
  const creditors = [];
  const debtors = [];

  for (const member of memberSummaries) {
    const balance = toNumber(member.balance, 0);
    if (balance > 0.5) {
      creditors.push({
        id: member.id,
        name: member.name || 'Thành viên',
        remaining: balance,
        bank: {
          bank_bin: member.bank_bin || '',
          bank_account: member.bank_account || '',
          bank_owner: member.bank_owner || '',
        },
      });
    } else if (balance < -0.5) {
      debtors.push({
        id: member.id,
        name: member.name || 'Thành viên',
        remaining: Math.abs(balance),
      });
    }
  }

  creditors.sort((a, b) => b.remaining - a.remaining);
  debtors.sort((a, b) => b.remaining - a.remaining);

  if (creditors.length === 0 || debtors.length === 0) {
    return [];
  }

  const hub = creditors[0];
  const transfers = [];

  // Phase 1: Every debtor transfers 100% of their debt once to the highest creditor (hub).
  for (const debtor of debtors) {
    const roundedAmount = Math.round(debtor.remaining);
    if (roundedAmount >= 1) {
      transfers.push({
        fromId: debtor.id,
        fromName: debtor.name,
        toId: hub.id,
        toName: hub.name,
        amount: roundedAmount,
        toBank: { ...hub.bank },
      });
    }
  }

  // Phase 2: The hub redistributes each remaining creditor's positive balance once.
  for (const creditor of creditors.slice(1)) {
    const roundedAmount = Math.round(creditor.remaining);
    if (roundedAmount >= 1) {
      transfers.push({
        fromId: hub.id,
        fromName: hub.name,
        toId: creditor.id,
        toName: creditor.name,
        amount: roundedAmount,
        toBank: { ...creditor.bank },
      });
    }
  }

  return transfers;
}

export function calculateTripSummary(tripData = {}) {
  const rawMembers = Array.isArray(tripData.members) ? tripData.members : [];
  const rawBills = Array.isArray(tripData.bills) ? tripData.bills : [];

  const validMemberIdsSet = new Set(
    rawMembers.map((m) => String(m?.id || '').trim()).filter(Boolean)
  );

  const memberMap = new Map();
  for (const m of rawMembers) {
    const id = String(m?.id || '').trim();
    if (!id) continue;
    memberMap.set(id, {
      id,
      name: m.name || 'Thành viên',
      paid: 0,
      consumed: 0,
      balance: 0,
      is_settled: Boolean(m.is_settled),
      is_owner: Boolean(m.is_owner),
      bank_bin: m.bank_bin || '',
      bank_account: m.bank_account || '',
      bank_owner: m.bank_owner || '',
      linked_account_id: m.linked_account_id || '',
      avatar_url: m.avatar_url || '',
      itemsBreakdown: [],
    });
  }

  let totalSpent = 0;
  let totalItems = 0;
  let unassignedItemsCount = 0;

  const billSummaries = rawBills.map((bill) => {
    const summary = calculateBillSummary(bill, validMemberIdsSet);
    totalSpent += summary.billTotal;
    totalItems += summary.itemResults.length;
    unassignedItemsCount += summary.unassignedCount;

    if (summary.payerId && memberMap.has(summary.payerId)) {
      memberMap.get(summary.payerId).paid += summary.billTotal;
    }

    for (const [memberId, share] of Object.entries(summary.memberShares)) {
      if (!memberMap.has(memberId)) continue;
      memberMap.get(memberId).consumed += share;
      const details = summary.memberItemBreakdown[memberId] || [];
      memberMap.get(memberId).itemsBreakdown.push(...details);
    }

    return summary;
  });

  const withBalance = Array.from(memberMap.values()).map((member) => ({
    ...member,
    balance: member.paid - member.consumed,
  }));

  // Người có số dư dương cao nhất là đầu mối nhận tiền nên tự động coi như đã thanh toán
  let highestCreditorId = null;
  let highestBalance = 0.5;
  for (const member of withBalance) {
    if (member.balance > highestBalance) {
      highestBalance = member.balance;
      highestCreditorId = member.id;
    }
  }

  const members = withBalance.map((member) => ({
    ...member,
    is_auto_settled: member.id === highestCreditorId,
    is_settled: Boolean(member.is_settled) || member.id === highestCreditorId,
  }));

  const transfers = simplifyDebts(members);

  return {
    totalSpent,
    totalBills: rawBills.length,
    totalItems,
    unassignedItemsCount,
    highestCreditorId,
    members,
    bills: billSummaries,
    transfers,
  };
}
