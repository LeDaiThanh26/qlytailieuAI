package com.example.qlytailieuAI.qlytailieuAI.configuration;

import java.nio.charset.StandardCharsets;

import javax.crypto.spec.SecretKeySpec;

import com.example.qlytailieuAI.qlytailieuAI.entity.User;
import com.example.qlytailieuAI.qlytailieuAI.repository.RevokedTokenRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.UserRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.stereotype.Component;

@Component
public class CustomJwtDecoder implements JwtDecoder {

    private final NimbusJwtDecoder nimbusJwtDecoder;
    private final RevokedTokenRepository invalidatedTokenRepository;
    private final UserRepository userRepository;

    public CustomJwtDecoder(
            @Value("${jwt.signerkey}") String signerKey,
            RevokedTokenRepository invalidatedTokenRepository,
            UserRepository userRepository) {

        SecretKeySpec secretKeySpec = new SecretKeySpec(
                signerKey.getBytes(StandardCharsets.UTF_8),
                "HmacSHA512"
        );

        this.nimbusJwtDecoder = NimbusJwtDecoder
                .withSecretKey(secretKeySpec)
                .macAlgorithm(MacAlgorithm.HS512)
                .build();

        this.invalidatedTokenRepository = invalidatedTokenRepository;
        this.userRepository = userRepository;
    }

    @Override
    public Jwt decode(String token) throws JwtException {

        // Xác minh chữ ký và thời hạn JWT
        Jwt jwt = nimbusJwtDecoder.decode(token);

        // Chỉ chấp nhận access token (không cho dùng refresh token làm access token)
        String tokenType = jwt.getClaimAsString("token_type");
        if (!"access".equals(tokenType)) {
            throw new JwtException("Token không phải access token");
        }

        // Token phải có JWT ID (jti)
        String jwtId = jwt.getId();

        if (jwtId == null || jwtId.isBlank()) {
            throw new JwtException("Token không có JWT ID");
        }

        // Kiểm tra token đã bị thu hồi hay chưa
        if (invalidatedTokenRepository.existsById(jwtId)) {
            throw new JwtException("Token đã bị thu hồi");
        }

        // Kiểm tra tài khoản còn hoạt động
        String email = jwt.getSubject();
        if (email != null && !email.isBlank()) {
            User user = userRepository.findByEmailIgnoreCase(email).orElse(null);
            if (user == null || !"ACTIVE".equalsIgnoreCase(user.getStatus())) {
                throw new JwtException("Tài khoản đã bị khóa hoặc không tồn tại");
            }
        }

        return jwt;
    }
}