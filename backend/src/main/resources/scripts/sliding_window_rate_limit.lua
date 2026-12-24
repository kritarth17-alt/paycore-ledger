local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]
local windowStart = now - window

redis.call('ZREMRANGEBYSCORE', key, '-inf', windowStart)

local currentCount = redis.call('ZCARD', key)
if currentCount < limit then
    redis.call('ZADD', key, now, member)
    redis.call('PEXPIRE', key, window)
    local remaining = limit - currentCount - 1
    return { 1, remaining, 0 }
end

local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
local retryAfterMs = window
if oldest and oldest[2] then
    local oldestTs = tonumber(oldest[2])
    retryAfterMs = math.max(1, (oldestTs + window) - now)
end

redis.call('PEXPIRE', key, window)
local retryAfterSeconds = math.max(1, math.ceil(retryAfterMs / 1000))
return { 0, 0, retryAfterSeconds }
