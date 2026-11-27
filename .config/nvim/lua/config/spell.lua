-- lua

-- Enable spell checking for certain file types
vim.api.nvim_create_augroup("spell", { clear = true })
vim.api.nvim_create_autocmd(
  { "BufRead", "BufNewFile" },
  { pattern = { "*.txt", "*.md", "*.tex" },
    group = 'spell',
    command = "setlocal spell" }
)

-- Keep spell checking on (]s, [s, z=) but make it unobtrusive: a faint dotted underline
-- instead of the loud red undercurl. Re-applied after every colourscheme change.
local function quiet_spell()
  local faint = { underdotted = true, sp = "#6c7086" }
  for _, group in ipairs({ "SpellBad", "SpellCap", "SpellRare", "SpellLocal" }) do
    vim.api.nvim_set_hl(0, group, faint)
  end
end
vim.api.nvim_create_autocmd("ColorScheme", { group = "spell", callback = quiet_spell })
quiet_spell()
