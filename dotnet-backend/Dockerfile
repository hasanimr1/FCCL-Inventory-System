FROM mcr.microsoft.com/dotnet/sdk:9.0 AS build
WORKDIR /src

# Copy solution and project files first for better layer caching
COPY FCCL.Inventory.slnx ./
COPY src/FCCL.Inventory.Domain/FCCL.Inventory.Domain.csproj src/FCCL.Inventory.Domain/
COPY src/FCCL.Inventory.Application/FCCL.Inventory.Application.csproj src/FCCL.Inventory.Application/
COPY src/FCCL.Inventory.Infrastructure/FCCL.Inventory.Infrastructure.csproj src/FCCL.Inventory.Infrastructure/
COPY src/FCCL.Inventory.Api/FCCL.Inventory.Api.csproj src/FCCL.Inventory.Api/

RUN dotnet restore FCCL.Inventory.slnx

# Copy everything else and publish
COPY src/ src/
RUN dotnet publish src/FCCL.Inventory.Api/FCCL.Inventory.Api.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:9.0 AS runtime
WORKDIR /app

ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080

COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "FCCL.Inventory.Api.dll"]
