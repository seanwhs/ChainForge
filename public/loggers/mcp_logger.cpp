// Build: g++ -std=c++17 mcp_logger.cpp -o mcp_logger && ./mcp_logger   (writes events.jsonl)
#include <cstdio>
#include <ctime>
#include <fstream>
#include <map>
#include <stdexcept>
#include <vector>
#include <string>

// Turns text into a quoted JSON string. In a real project, use a library such as nlohmann/json.
std::string q(const std::string& in) {
    std::string out = "\"";
    for (unsigned char c : in) {
        if (c == '"' || c == '\\') { out += '\\'; out += c; }
        else if (c < 32) { char b[8]; std::snprintf(b, sizeof b, "\\u%04x", c); out += b; }
        else out += c;
    }
    return out + "\"";
}

// `fields` is the rest of the record, already in JSON form. Not safe across threads without a lock.
void logEvent(const std::string& type, const std::string& fields) {
    static const std::map<std::string, std::vector<std::string>> required = {
        {"TELEM-008", {"agent_identity", "tool", "authorized"}},
        {"TELEM-009", {"credential_name", "ttl_seconds", "issuer_auth"}},
        {"TELEM-010", {"login_name", "server", "client_host"}}};
    auto it = required.find(type);
    if (it != required.end())
        for (const auto& name : it->second)
            if (fields.find("\"" + name + "\":") == std::string::npos)
                throw std::invalid_argument(type + " is missing " + name);
    char ts[32];
    std::time_t now = std::time(nullptr);
    std::strftime(ts, sizeof ts, "%Y-%m-%dT%H:%M:%SZ", std::gmtime(&now));
    std::ofstream("events.jsonl", std::ios::app)
        << "{\"ts\":" << q(ts) << ",\"event_type\":" << q(type) << "," << fields << "}\n";
}

int main() {
    // Summarise arguments and log credential names only, never secrets.
    logEvent("TELEM-008", "\"agent_identity\":null,\"tool\":" + q("warehouse.query") +
             ",\"arguments_summary\":" + q("list servers") + ",\"authorized\":false,\"session_id\":" + q("s-1"));
    logEvent("TELEM-008", "\"agent_identity\":null,\"tool\":" + q("warehouse.exec") +
             ",\"arguments_summary\":" + q("remote query (redacted)") + ",\"authorized\":false,\"session_id\":" + q("s-1"));
    logEvent("TELEM-009", "\"credential_name\":" + q("demo_daily") + ",\"audience\":\"*\",\"scope\":\"read\""
             ",\"ttl_seconds\":86400,\"issuer_auth\":\"None\"");
    logEvent("TELEM-010", "\"login_name\":\"demo_daily\",\"server\":\"wh-a\",\"client_host\":\"sbx-1\",\"result\":\"success\"");
}
