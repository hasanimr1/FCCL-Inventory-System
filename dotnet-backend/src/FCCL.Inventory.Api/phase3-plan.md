---
name: phase-3-architectural-improvements
description: Phase 3 architectural improvements plan
metadata:
  type: project
---

# Phase 3: Architectural Improvements

1.  **Objective**: Enhance system architecture, improve caching granularity, and enable background processing.

2.  **Tasks**:
    *   **Fine-tuning Caching**:
        *   Implement `ETag` and `Last-Modified` headers manually for key entities (`Assets`, `WorkOrders`) to support conditional requests (304 Not Modified).
    *   **Background Tasks**:
        *   Investigate and implement **Hangfire** for offloading heavy, non-time-critical tasks (e.g., generating audit reports, sending automated email notifications, periodic database maintenance).
    *   **Performance Monitoring**:
        *   Add basic request/response logging for slow API calls to identify further bottlenecks.

3.  **Prioritization**:
    *   Task 1: Implement conditional requests (ETag/Last-Modified) for critical assets.
    *   Task 2: Setup Hangfire infrastructure.
    *   Task 3: Refactor existing heavy background work into Hangfire jobs.
