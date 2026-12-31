export default {
  fields:
    'name! department! fiscalPeriod! currency allocatedAmountPaise! startDate! endDate! status notes',
  omit: 'department',
  statuses: 'active draft frozen closed expired',
}
