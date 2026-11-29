local augroup = vim.api.nvim_create_augroup
local autocmd = vim.api.nvim_create_autocmd

-- editorial mode owns number/cursorline while active
local function editorial_active()
  local ok, e = pcall(require, 'config.editorial')
  return ok and e.active()
end

local inactive_group = augroup('inactive_buffer_settings', { clear = true })

autocmd({ 'BufEnter', 'InsertLeave', 'CmdWinLeave', 'CmdlineLeave', 'ExitPre' }, {
  group = inactive_group,
  pattern = '*',
  callback = function() if not editorial_active() then vim.cmd('set nu rnu cursorline') end end
})

autocmd({ 'BufLeave', 'InsertEnter', 'CmdWinEnter', 'CmdlineEnter' }, {
  group = inactive_group,
  pattern = '*',
  callback = function() if not editorial_active() then vim.cmd('set nu nornu nocursorline') end end
})
