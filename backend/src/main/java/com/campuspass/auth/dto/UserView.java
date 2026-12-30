package com.campuspass.auth.dto;

import java.util.List;

public record UserView(Long id, String username, String nickname, List<String> roles) {
}
