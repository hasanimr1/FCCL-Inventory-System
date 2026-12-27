import { describe, it, expect } from 'vitest';
import {
  createPartialCredential,
  verifyPartialPassword,
  MAX_LOGIN_ATTEMPTS,
} from './authService.ts';
import {
  authorizeAction,
  canAccessTab,
} from './rbac.ts';
import {
  createPurchaseRequest,
  approvePurchaseRequest,
  generatePurchaseOrderFromPR,
  completePurchaseOrder,
} from './procurementService.ts';
import {
  INITIAL_VENDORS,
  INITIAL_ASSETS,
} from '../../../mock-backend/data/mockInventoryData.ts';
import { PurchaseRequest, UserAccount } from '../types/inventory.ts';

/* ==========================================================================
   1. Partial Password Authentication Tests
   ========================================================================== */

describe('Partial Password Authentication', () => {
  it('correct requested digit positions pass authentication', () => {
    const user: UserAccount = {
      id: 'test-user-1',
      username: 'test.admin@fccl.com.pk',
      fullName: 'Test Admin',
      role: 'Admin',
      plantId: 'plant-1',
      department: 'IT Infrastructure',
      ...createPartialCredential('841295', 'fixed_salt_123'),
      failedAttempts: 0,
      salt: 'fixed_salt_123',
    };

    const challenge = [2, 4, 6];
    const submittedDigits = {
      2: '4',
      4: '2',
      6: '5',
    };

    const result = verifyPartialPassword(user, challenge, submittedDigits);
    expect(result.success).toBe(true);
    expect(result.locked).toBe(false);
    expect(user.failedAttempts).toBe(0);
  });

  it('wrong digits are rejected and decrement remaining attempts', () => {
    const user: UserAccount = {
      id: 'test-user-2',
      username: 'test.user@fccl.com.pk',
      fullName: 'Test User',
      role: 'Employee',
      plantId: 'plant-1',
      department: 'Plant Operations',
      ...createPartialCredential('628149', 'fixed_salt_456'),
      failedAttempts: 0,
      salt: 'fixed_salt_456',
    };

    const challenge = [1, 3, 5];
    const wrongSubmission = {
      1: '6',
      3: '9', // WRONG
      5: '4',
    };

    const result = verifyPartialPassword(user, challenge, wrongSubmission);
    expect(result.success).toBe(false);
    expect(result.locked).toBe(false);
    expect(user.failedAttempts).toBe(1);
    expect(result.attemptsRemaining).toBe(MAX_LOGIN_ATTEMPTS - 1);
  });

  it('consecutive failed attempts trigger account lockout', () => {
    const user: UserAccount = {
      id: 'test-user-3',
      username: 'lockout.target@fccl.com.pk',
      fullName: 'Lockout Target',
      role: 'Employee',
      plantId: 'plant-2',
      department: 'Maintenance',
      ...createPartialCredential('519374', 'fixed_salt_789'),
      failedAttempts: 0,
      salt: 'fixed_salt_789',
    };

    const challenge = [2, 4, 6];
    const wrongDigits = { 2: '0', 4: '0', 6: '0' };

    for (let i = 1; i <= MAX_LOGIN_ATTEMPTS; i++) {
      const res = verifyPartialPassword(user, challenge, wrongDigits);
      if (i < MAX_LOGIN_ATTEMPTS) {
        expect(res.success).toBe(false);
        expect(res.locked).toBe(false);
        expect(user.failedAttempts).toBe(i);
      } else {
        expect(res.success).toBe(false);
        expect(res.locked).toBe(true);
        expect(user.failedAttempts).toBe(MAX_LOGIN_ATTEMPTS);
      }
    }

    expect(user.lockedUntil).toBeDefined();
  });
});

/* ==========================================================================
   2. Role-Based Access Control (RBAC) Enforcement Tests
   ========================================================================== */

describe('RBAC Enforcement', () => {
  it('System Admin and Admin have PR approval and PO generation authority', () => {
    expect(authorizeAction('System Admin', 'APPROVE_PURCHASE_REQUEST').authorized).toBe(true);
    expect(authorizeAction('Admin', 'APPROVE_PURCHASE_REQUEST').authorized).toBe(true);
    expect(authorizeAction('System Admin', 'GENERATE_PURCHASE_ORDER').authorized).toBe(true);
  });

  it('Employee and Auditor cannot approve PRs or generate POs', () => {
    expect(authorizeAction('Employee', 'APPROVE_PURCHASE_REQUEST').authorized).toBe(false);
    expect(authorizeAction('Employee', 'GENERATE_PURCHASE_ORDER').authorized).toBe(false);
    expect(authorizeAction('Auditor', 'APPROVE_PURCHASE_REQUEST').authorized).toBe(false);
  });

  it('tab navigation permissions', () => {
    expect(canAccessTab('Employee', 'overview')).toBe(true);
    expect(canAccessTab('Employee', 'assets')).toBe(false);
    expect(canAccessTab('Auditor', 'audit')).toBe(true);
  });
});

/* ==========================================================================
   3. PR Sequence Tests
   ========================================================================== */

describe('PR Sequence', () => {
  it('PR creation, Admin approval, and PO generation', () => {
    const vendor = INITIAL_VENDORS[0];

    const pr = createPurchaseRequest(
      {
        title: 'Hattar SCADA Nodes',
        department: 'Kiln Automation',
        plantId: 'plant-1',
        priority: 'High',
        justification: 'Replacement',
        items: [{
          description: 'Server',
          category: 'Server',
          quantity: 2,
          estimatedUnitPricePKR: 800000,
          suggestedModel: 'Dell R660',
        }],
        targetVendorId: vendor.id,
      },
      'Muhammad Tariq',
      'Employee'
    );

    expect(pr.status).toBe('Pending Approval');

    const approvedPR = approvePurchaseRequest(pr, 'Approved', 'Imran Ashraf', 'Admin');
    expect(approvedPR.status).toBe('Approved');

    const { purchaseOrder, updatedPR } = generatePurchaseOrderFromPR(
      approvedPR,
      vendor,
      'Imran Ashraf',
      'Admin'
    );
    expect(updatedPR.status).toBe('Converted to PO');
    expect(purchaseOrder.orderStatus).toBe('Started');
  });
});

/* ==========================================================================
   4. Automatic Hardware Register Tests
   ========================================================================== */

describe('Automatic Hardware Register', () => {
  it('PO completion adds items to Hardware Register', () => {
    const vendor = INITIAL_VENDORS[0];
    const initialAssetCount = INITIAL_ASSETS.length;

    const dummyPR: PurchaseRequest = {
      id: 'pr-test-seq',
      prNumber: 'PR-HTR-2026-999',
      title: 'Test',
      department: 'IT',
      plantId: 'plant-1',
      requestedBy: 'Engineer',
      requesterRole: 'Employee',
      priority: 'High',
      justification: 'Expansion',
      requestedDate: '2026-11-09',
      totalEstimatedCostPKR: 1900000,
      status: 'Approved',
      items: [{
        id: 'pri-1',
        description: 'Server',
        category: 'Server',
        quantity: 2,
        estimatedUnitPricePKR: 850000,
        estimatedTotalPKR: 1700000,
      }],
    };

    const { purchaseOrder } = generatePurchaseOrderFromPR(dummyPR, vendor, 'Imran Ashraf', 'Admin');
    const completion = completePurchaseOrder(purchaseOrder, INITIAL_ASSETS, 'Zahid Mehmood', 'Admin');

    expect(completion.updatedPO.orderStatus).toBe('Completed');
    expect(completion.newAssets.length).toBe(2);
    expect(completion.newAssets.length + INITIAL_ASSETS.length).toBe(initialAssetCount + 2);
  });
});