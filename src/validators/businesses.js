import { HttpError } from '../utils/http.js'

export const businessCategories = ['Fashion', 'Food', 'Technology', 'Property']

export function validateBusinessSubmission(body) {
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const category = typeof body.category === 'string' ? body.category.trim() : ''
  const description = typeof body.description === 'string' ? body.description.trim() : ''
  const errors = {}

  if (!name) errors.name = 'Business name is required.'
  else if (name.length > 100) errors.name = 'Business name must be 100 characters or fewer.'

  if (!businessCategories.includes(category)) {
    errors.category = 'Choose a supported business category.'
  }

  if (!description) errors.description = 'A short description is required.'
  else if (description.length > 300) errors.description = 'Description must be 300 characters or fewer.'

  if (Object.keys(errors).length) {
    throw new HttpError(400, 'Please correct the business listing details.', { fields: errors })
  }

  return { name, category, description }
}
