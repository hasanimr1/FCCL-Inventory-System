# Validation Checklist

## Employees - Add/Edit Employee
- [x] `employeeName`: Required, Non-empty string
- [x] `designation`: Required, Non-empty string
- [x] `employeeId`: Required, Non-empty string, Unique
- [x] `department`: Required, Non-empty string
- [x] `email`: Optional, Valid email format
- [x] `phone`: Optional, Format: +92 000 0000000

## Categories - Create/Edit Item Category
- [x] `categoryName`: Required, Non-empty string
- [x] `categoryCode`: Required, Non-empty string, Unique
- [x] `categoryDescription`: Required, Non-empty string, Max 250 chars

## Procurement - Create Purchase Request
- [x] `requestTitle`: Required, Non-empty string
- [x] `justification`: Required, Non-empty string
- [x] `items`: Required, at least one item
    - [x] `description`: Required, Non-empty string
    - [x] `qty`: Required, Integer, >= 1
    - [x] `unitPrice`: Required, Number, >= 0

## Spare Parts - Register Spare Part
- [x] `partDescription`: Required, Non-empty string
- [x] `qty`: Required, Integer, >= 0 (depending on mode)
- [x] `costPKR`: Required, Number, > 0
- [x] `minThreshold`: Required, Integer, >= 1

## Assets - Register/Edit Device
- [x] `modelName`: Required, Non-empty string
- [x] `serialNumber`: Required, Non-empty string
- [x] `qty`: Required, Integer, >= 1
- [x] `costPKR`: Required, Number, > 0
- [x] `warrantyEndDate`: Required, Valid date

## Work Orders - Create/Edit Work Order
- [x] `title`: Required, Non-empty string
- [x] `instructions`: Required, Non-empty string
- [x] `hardwareChanges`: Optional, structured (Component, OldValue, NewValue)
    - [x] `Component`: Required (if present)
    - [x] `OldValue`: Required (if present)
    - [x] `NewValue`: Required (if present)
