export default {
  fields:
    'title! department! priority requiredDeliveryDate! currency businessJustification! acknowledgeDuplicate',
  omit: 'department',
  lines: 'product description quantity! unitOfMeasurement estimatedUnitPricePaise notes',
  statuses: 'draft pending approved rejected ordered cancelled',
}
