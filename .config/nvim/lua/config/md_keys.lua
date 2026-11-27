-- Markdown buffer keys, borrowed from the /grill-me round file:
--   ]q / [q     next / previous heading (any level, skips fenced code)
--   <leader>x   toggle a list-item checkbox: [ ] <-> [x]; plain item -> [ ]
local M = {}

local item = "^(%s*[-*+]%s+)"
local numbered = "^(%s*%d+[.)]%s+)"

function M.toggle_line(line)
  for _, pat in ipairs({ item, numbered }) do
    local lead = line:match(pat)
    if lead then
      local rest = line:sub(#lead + 1)
      local box, tail = rest:match("^%[([ xX])%](.*)$")
      if box == " " then
        return lead .. "[x]" .. tail
      elseif box then
        return lead .. "[ ]" .. tail
      end
      return lead .. "[ ] " .. rest
    end
  end
  return line
end

local function headings(lines)
  local out, fence = {}, false
  for i, l in ipairs(lines) do
    if l:match("^%s*```") or l:match("^%s*~~~") then
      fence = not fence
    elseif not fence and l:match("^#+%s") then
      out[#out + 1] = i
    end
  end
  return out
end

function M.heading_jump(dir)
  local cur = vim.api.nvim_win_get_cursor(0)[1]
  local hs = headings(vim.api.nvim_buf_get_lines(0, 0, -1, false))
  local target
  if dir > 0 then
    for _, n in ipairs(hs) do
      if n > cur then target = n break end
    end
  else
    for i = #hs, 1, -1 do
      if hs[i] < cur then target = hs[i] break end
    end
  end
  if target then
    vim.cmd("normal! m'")
    vim.api.nvim_win_set_cursor(0, { target, 0 })
    vim.cmd("normal! zt")
  end
end

function M.attach(buf)
  local o = { buffer = buf, silent = true }
  vim.keymap.set("n", "]q", function()
    for _ = 1, vim.v.count1 do M.heading_jump(1) end
  end, vim.tbl_extend("force", o, { desc = "Next markdown heading" }))
  vim.keymap.set("n", "[q", function()
    for _ = 1, vim.v.count1 do M.heading_jump(-1) end
  end, vim.tbl_extend("force", o, { desc = "Previous markdown heading" }))
  vim.keymap.set("n", "<leader>x", function()
    local n = vim.api.nvim_win_get_cursor(0)[1]
    local l = vim.api.nvim_get_current_line()
    local t = M.toggle_line(l)
    if t ~= l then vim.api.nvim_buf_set_lines(0, n - 1, n, false, { t }) end
  end, vim.tbl_extend("force", o, { desc = "Toggle markdown checkbox" }))
end

return M
