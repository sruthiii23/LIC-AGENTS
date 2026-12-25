# LeadTrack – Entity Relationship Diagram & Database Architecture

All monetary fields use `numeric(14,2)`, all timestamps use `timestamptz`, all primary keys use `uuid`.

```mermaid
erDiagram
    profiles ||--o| development_officers : "is"
    profiles ||--o| agents : "is"
    development_officers ||--o{ agents : "manages"
    development_officers ||--o{ leads : "owns team"
    agents ||--o{ leads : "assigned"
    products ||--o{ leads : "product interest"
    lead_sources ||--o{ leads : "source"
    lead_stages ||--o{ leads : "current stage"
    leads ||--o{ lead_stage_history : "transitions"
    leads ||--o{ lead_activities : "timeline"
    leads ||--o{ follow_ups : "follow-ups"
    leads ||--o{ meetings : "discussions"
    agents ||--o{ monthly_targets : "targets"
    development_officers ||--o{ monthly_targets : "team targets"
    profiles ||--o{ audit_logs : "performs"
    profiles ||--o{ notifications : "receives"
```

## Role Permission Matrix (PostgreSQL RLS Enforced)

| Capability | Master Admin | DO / Admin | Agent |
|---|:---:|:---:|:---:|
| Manage DO accounts & deactivate users | Yes | No | No |
| Manage agents | All | Own team only | Read self |
| View leads | All | Own team only | Own assigned only |
| Create leads | Yes | Own team | Self |
| Reassign leads | Any active agent | Own team agents only | No |
| Confirm Policy Issued / Reopen terminal lead | Yes | Own team | No |
| Configure products / sources / stages | Yes | Read only | Read only |
| Set monthly targets | Organization-wide | Own team agents | Read own only |
| Manage meeting requests | All | Own team | Request & view own |
| Export CSV reports | Organization-wide | Own team only | Own permitted rows |
| View audit logs | Yes | No | No |
| View notifications | Own only | Own only | Own only |
