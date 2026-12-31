export default {
  fields:
    'purchaseRequest! selectedQuotation supplier expectedDeliveryDate! paymentTerms shippingChargesPaise isInterState notes deliveryAddressSnapshot billingAddressSnapshot',
  omit: 'purchaseRequest supplier selectedQuotation isInterState',
  lines: 'product description! quantity! unitPricePaise! discountPaise gstRate unitOfMeasurement',
  statuses:
    'draft pending approved sent confirmed shipped partially_delivered delivered completed cancelled',
}
