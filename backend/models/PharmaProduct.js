import mongoose from 'mongoose';

const activeIngredientSchema = new mongoose.Schema({
  name: { type: String, default: '' },
  strength: { type: String, default: '' },
  fullDescription: { type: String, default: '' }
}, { _id: false });

const pharmaProductSchema = new mongoose.Schema({
  productId: {
    type: Number,
    required: true,
    unique: true,
    index: true
  },
  brandName: {
    type: String,
    required: true,
    index: true
  },
  manufacturer: {
    type: String,
    default: '',
    index: true
  },
  priceInr: {
    type: Number,
    default: 0
  },
  isDiscontinued: {
    type: Boolean,
    default: false
  },
  dosageForm: {
    type: String,
    default: ''
  },
  packSize: {
    type: Number,
    default: 0
  },
  packUnit: {
    type: String,
    default: ''
  },
  numActiveIngredients: {
    type: Number,
    default: 0
  },
  primaryIngredient: {
    type: String,
    default: '',
    index: true
  },
  primaryStrength: {
    type: String,
    default: ''
  },
  activeIngredients: {
    type: [activeIngredientSchema],
    default: []
  },
  therapeuticClass: {
    type: String,
    default: '',
    index: true
  },
  packagingRaw: {
    type: String,
    default: ''
  },
  manufacturerRaw: {
    type: String,
    default: ''
  }
}, {
  timestamps: true,
  collection: 'pharma_products'
});

// Compound text index for full-text search across key fields
pharmaProductSchema.index(
  {
    brandName: 'text',
    manufacturer: 'text',
    primaryIngredient: 'text',
    therapeuticClass: 'text'
  },
  {
    weights: {
      brandName: 10,
      primaryIngredient: 5,
      manufacturer: 3,
      therapeuticClass: 1
    },
    name: 'pharma_text_search_idx'
  }
);

const PharmaProduct = mongoose.model('PharmaProduct', pharmaProductSchema);

export default PharmaProduct;
