export default {
  fields:
    'purchaseRequest! supplier! validUntil! estimatedDeliveryDays! paymentTerms currency shippingChargesPaise deliveryTerms notes document',
  omit: 'purchaseRequest supplier currency',
  lines: 'product description! quantity! unitPricePaise! discountPaise gstRate unitOfMeasurement',
  statuses: 'draft submitted under_review shortlisted selected rejected expired withdrawn',
}
