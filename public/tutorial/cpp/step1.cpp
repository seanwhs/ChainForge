#include <ctime>
#include <fstream>
#include <iostream>
#include <string>

int main() {
    std::ofstream file("events.jsonl", std::ios::app);
    file << R"({"ts":"2026-12-30T04:00:00Z","event_type":"TELEM-008","agent_identity":null,"tool":"warehouse.query","authorized":false})" << "\n";
}
