/**
 * Waitlist endpoint
 *
 * POST /api/waitlist
 * Body: { email: string, source?: string, consent_given?: boolean }
 *
 * source defaults to 'landing' when absent (landing page sends only { email }).
 * consent_given defaults to false when absent.
 *
 * Validates the email, inserts into `waitlist_emails`, and handles
 * duplicate entries gracefully (idempotent — re-joining is not an error).
 *
 * Uses the same supabaseAdmin pattern as every other route file.
 */

const express = require('express')
const { isValidEmail } = require('../lib/validate')

const router = express.Router()

router.post('/', async (req, res) => {
  const sb = req.supabaseAdmin   // attached in backend/src/index.js

  const rawEmail = req.body?.email
  if (!rawEmail || !isValidEmail(rawEmail)) {
    return res.status(400).json({ error: 'A valid email address is required.' })
  }

  const email         = rawEmail.trim().toLowerCase()
  const source        = typeof req.body?.source === 'string' ? req.body.source : 'landing'
  const consent_given = req.body?.consent_given === true

  const { error } = await sb
    .from('waitlist_emails')
    .insert({ email, source, consent_given })

  if (error) {
    // Postgres unique-constraint violation code — treat duplicate as success
    if (error.code === '23505') {
      // Already saved, but now they have agreed to updates: record the yes.
      // A later "no" never overwrites an earlier yes; that's what unsubscribe is for.
      if (consent_given) {
        const { error: updateError } = await sb
          .from('waitlist_emails')
          .update({ consent_given: true })
          .eq('email', email)
        if (updateError) {
          console.error('[waitlist] consent update error:', updateError.message)
          return res.status(500).json({ error: 'Could not save your email. Please try again.' })
        }
      }
      return res.json({ ok: true, message: 'Already on the waitlist.' })
    }
    console.error('[waitlist] insert error:', error.message)
    return res.status(500).json({ error: 'Could not save your email. Please try again.' })
  }

  return res.status(201).json({ ok: true, message: 'Added to waitlist.' })
})

module.exports = router
